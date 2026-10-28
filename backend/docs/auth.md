# Auth

Username and password in, a signed access token out. The token is **stateless**:
nothing about it is written to the database, and no table exists for sessions,
devices or issued tokens. Validity is decided entirely by the signature and the
`exp` claim.

## The token

`POST /api/auth/login` returns an HS256 JWT, valid one hour
(`ACCESS_TOKEN_TTL` in `app/services/auth.py`), signed with `JWT_SECRET_TOKEN`.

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

The timings match too. A wrong password spends ~50ms in argon2. A missing
username spends the same ~50ms verifying against `DECOY_HASH`
(`app/utils/password.py`), a hash made at startup with the same parameters as
every real one. Without it, a missing username returned in microseconds, which
was enough to enumerate accounts. The flip side is that every login attempt now
costs a full hash, real username or not, which is half of why login is
rate limited.

Hashing and verifying run in a worker thread, so a login does not hold up other
requests. At most two run at once, because each one holds 64 MiB on a 2 GB box,
and the rest wait their turn.

## Rate limits

Login is limited per address, in two layers:

| where | limit | answer |
| --- | --- | --- |
| Cloudflare's edge | 5 per 10 seconds, blocked for 10 | `429`, Cloudflare's HTML page |
| the app (`app/services/rate_limit.py`) | 5 per minute and 30 per hour | `429 {"detail": "too many attempts, try again later"}` and `Retry-After` |

The edge rule exists only in the dashboard. How to create and check it is in
[deployment.md](../../docs/deployment.md#the-login-rate-limit-rule). The app's limits are a moving
window keyed on `client_ip()`, so behind Cloudflare a client cannot pick its bucket. Every attempt counts,
successful ones included, because each one costs a hash. A refused attempt does not count, so hammering
does not push the window further out. Two typos and a correct password never get near it.

The counters live in process memory and are only right with one uvicorn worker. They reset on every
restart. There is deliberately no per-username limit, because it would let anyone lock the admin out. See
[ADR 7](../../docs/adr/0007-login-is-rate-limited-in-process.md).

## Enforcing it

Annotate a route parameter `CurrentUserDep` (`app/routes/dependencies.py`) and
the user is loaded from the token or the request is rejected. `GET /api/auth/me`
is the example, and is what the frontend calls to check a stored token.

A route that only an admin may call takes `AdminUserDep` instead, which is
`CurrentUserDep` plus a `403 {"detail": "admins only"}` for anyone whose role is
not admin. See [Roles](#roles).

**This is the only real access check.** The frontend's `RequireAuth` and
`RequireAdmin` guards just avoid rendering a page that would fail anyway.

## Registration is closed

`POST /api/users/register` takes `AdminUserDep`, so only a signed-in admin can
create another account. A new account is a guest unless the request names another
`role_id`.

The cost is that an empty database has no way in. Nothing can register because
nothing can sign in, so the first account of a fresh deployment has to be made
out of band, against that database directly:

```sh
docker compose run --rm backend python -c "
import asyncio
from app.dto.users import UserCreate
from app.lib.db import session_factory
from app.models import RoleId
from app.services import users as user_service

async def main() -> None:
    async with session_factory() as session:
        await user_service.create(session, UserCreate(username='...', password='...', role_id=RoleId.ADMIN))

asyncio.run(main())
"
```

On a dev machine, without compose, the same script runs from `backend/` as
`uv run python -c "..."`, against whatever `backend/.env` points at.

That reuses the same service the endpoint does, so the password is hashed the one
way this app hashes passwords. The first account has to be an admin, or nobody
can ever add a second. Run it once, then sign in and add the rest through the API.

## Roles

A user has exactly one role. Roles are rows in the `roles` table (a `smallint`
identity `id` and a unique `name`), and `users.role_id` points at one. Today there
are two, `ADMIN` and `GUEST`. An admin reaches everything; a guest reaches
everything except the admin pages and the endpoints behind them.

| endpoint | who |
| --- | --- |
| `GET /api/users`, `POST /api/users/register`, `DELETE /api/users` | admin |
| `PATCH /api/users/{user_id}/role`, `GET /api/roles` | admin |
| `PATCH /api/users/{user_id}/password/reset` | admin |
| `PATCH /api/users/{user_id}` | yourself, or anybody for an admin |
| everything else that needs a token | any signed-in user |

`GET /api/users/{user_id}` is your own account only, admins included. Anybody else's
id answers `404 user not found`, exactly as a missing one does, so an id cannot be
probed; an admin reads other accounts from the list.

Renaming is your own account, or anybody's for an admin. Changing a password through
`PATCH /api/users/{user_id}/password` is your own account only and always asks for the
current one, because the token proves the session, not the person holding it. An admin
resets anybody's password instead, own account included, through
`PATCH /api/users/{user_id}/password/reset`, which asks for no current password: the
admin does not know it, and hands the new one to the user, who changes it afterwards.
A guest calling either admin path for somebody else gets a `403`. Nobody can change their own role, which is also what guarantees an admin
always exists: whoever asks is one, and cannot demote themselves.

Code tells roles apart by **id, never by name**: `RoleId` in `app/models/role.py`
and `ROLE_ID` in `frontend/src/auth/roles.ts` hold the same ids, and names are only
ever shown. The role is not in the token. `get_current_user` loads the user row on
every request anyway, so a changed role counts from the caller's next request,
while a frontend holding a cached `/auth/me` keeps drawing its old nav until that
token is replaced. That is harmless, because the endpoints are what refuse. Why it
is shaped this way is
[ADR 6](../../docs/adr/0006-roles-are-a-lookup-table.md).

**Roles change only through a migration, never by hand.** The ids in the
constants hold because every branch runs the same inserts in the same order.

- **Adding a role** - `uv run alembic revision -m "<name> role"`, with an upgrade
  of `op.execute("INSERT INTO roles (name) VALUES ('EDITOR')")` and a downgrade
  that deletes it. `alembic/versions/*_seed_roles.py` is the example. The role
  takes the identity's next id. Add that id to `RoleId` and `ROLE_ID` only if code
  has to check for the role. It shows up in the users table's add-user and
  edit-user dialogs on its own, because both read `GET /api/roles`.
- **Renaming a role** - one migration,
  `UPDATE roles SET name = 'NEW' WHERE id = <id>`, and no code change.
- **Removing a role** - first move its users to another role in the same migration,
  because the foreign key refuses to delete a role anybody still has. Then delete
  the row, and drop its id from both constants if they named it.

## Adding things later

None of this is built.

- **Refresh tokens** — issue a second token with `typ: "refresh"` and a long TTL,
  store it in an httpOnly cookie, drop the access token to ~15 minutes and keep it
  in memory on the client instead of `sessionStorage`.
- **Log out every session** — add a `token_version` integer to `users`, put it in
  the claims, and compare it on validate. `UPDATE users SET token_version =
  token_version + 1` then kills every outstanding token for that user within the
  hour. One migration, a few lines, still nothing per-token in the database.
  `PATCH /api/users/{user_id}/password` and `.../password/reset` are what want
  this: today a password change or an admin's reset leaves tokens issued under
  the old one working until they expire, and both confirmations say so.
- **Revoke one token** — a denylist of `jti` values with a TTL matching the
  token's, in something like Redis. The claim is already there.

The first is a feature; the second and third are the price of statelessness — a
token stays valid until it expires because nothing is consulted to say otherwise.
An hour is the chosen size of that window.
