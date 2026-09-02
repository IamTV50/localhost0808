# Auth

Username and password in, a signed access token out. The token is **stateless**:
nothing about it is written to the database, and no table exists for sessions,
devices or issued tokens. Validity is decided entirely by the signature and the
`exp` claim.

## The token

`POST /api/auth/login` returns an HS256 JWT, valid one hour
(`ACCESS_TOKEN_TTL_MINUTES`), signed with `JWT_SECRET_TOKEN`.

```json
{ "sub": "<user uuid>", "typ": "access", "jti": "<uuid>", "iat": 0, "exp": 0 }
```

`sub`, `iat` and `exp` do the work. The other two are unused today and exist so
the token format never has to change:

- **`typ`** — a future refresh token carries `"refresh"`, and the access-token
  check rejects anything that is not `"access"`. Both would be signed with the
  same key, so without this claim a refresh token could be replayed as an access
  token. Adding it once tokens are already issued means a migration window.
- **`jti`** — a unique id per token, so a denylist can revoke a single token
  later without reissuing anything.

Every rejection - expired, wrong signature, wrong `typ`, deleted user, garbage -
returns the same `401 {"detail": "invalid or expired token"}`. A bad login is
likewise one message, `"invalid username or password"`, whether the username
exists or not. An empty username or password is a `400` before any query runs.

The timings still differ: a missing username returns in microseconds while a
wrong password spends ~50ms in argon2, which is enough to enumerate accounts.
That was knowingly left alone while `/users/register` was open, because a `409` on
a taken username is a far louder oracle than a 50ms gap. **That endpoint is now
closed, so this is the remaining one and is worth fixing** - verify against a
decoy hash when the user is missing, so both paths cost the same.

## Enforcing it

Annotate a route parameter `CurrentUserDep` (`app/routes/dependencies.py`) and
the user is loaded from the token or the request is rejected. `GET /api/auth/me`
is the example, and is what the frontend calls to check a stored token.

**This is the only real access check.** The frontend's `RequireAuth` guard just
avoids rendering a page that would fail anyway.

## Registration is closed

`POST /api/users/register` takes `CurrentUserDep`, so only a signed-in user can
create another one. There are no roles yet, so any account can add any other; if
that stops being good enough, this is the route that grows an admin check.

The cost is that an empty database has no way in. Nothing can register because
nothing can sign in, so the first account of a fresh deployment has to be made
out of band, against that database directly:

```sh
docker compose run --rm backend python -c "
import asyncio
from app.dto.users import UserCreate
from app.lib.db import session_factory
from app.services import users as user_service

async def main() -> None:
    async with session_factory() as session:
        await user_service.create(session, UserCreate(username='...', password='...'))

asyncio.run(main())
"
```

That reuses the same service the endpoint does, so the password is hashed the one
way this app hashes passwords. Run it once, then sign in and add the rest through
the API.

## Adding things later

None of this is built.

- **Refresh tokens** — issue a second token with `typ: "refresh"` and a long TTL,
  store it in an httpOnly cookie, drop the access token to ~15 minutes and keep it
  in memory on the client instead of `sessionStorage`.
- **Log out every session** — add a `token_version` integer to `users`, put it in
  the claims, and compare it on validate. `UPDATE users SET token_version =
  token_version + 1` then kills every outstanding token for that user within the
  hour. One migration, a few lines, still nothing per-token in the database.
  `PATCH /api/users/{user_id}/password` is what wants this: today a password
  change leaves tokens issued under the old one working until they expire, and
  the confirmation on the account page says so.
- **Revoke one token** — a denylist of `jti` values with a TTL matching the
  token's, in something like Redis. The claim is already there.

The first is a feature; the second and third are the price of statelessness — a
token stays valid until it expires because nothing is consulted to say otherwise.
An hour is the chosen size of that window.
