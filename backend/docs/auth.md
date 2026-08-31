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
That is knowingly left alone, because `/user/register` answers `409` on a taken
username and is a far louder oracle than a 50ms gap. **Close that endpoint and
this becomes worth fixing** - verify against a decoy hash when the user is
missing, so both paths cost the same.

## Enforcing it

Annotate a route parameter `CurrentUserDep` (`app/routes/dependencies.py`) and
the user is loaded from the token or the request is rejected. `GET /api/auth/me`
is the example, and is what the frontend calls to check a stored token.

**This is the only real access check.** The frontend's `RequireAuth` guard just
avoids rendering a page that would fail anyway.

## Registration is open

`POST /api/user/register` takes anyone. It exists because the database starts
empty and there is no other way to create the first account. Before this backend
is reachable from anywhere real, that endpoint has to be removed, moved behind an
admin check, or gated by an invite.

## Adding things later

None of this is built.

- **Refresh tokens** — issue a second token with `typ: "refresh"` and a long TTL,
  store it in an httpOnly cookie, drop the access token to ~15 minutes and keep it
  in memory on the client instead of `sessionStorage`.
- **Log out every session** — add a `token_version` integer to `users`, put it in
  the claims, and compare it on validate. `UPDATE users SET token_version =
  token_version + 1` then kills every outstanding token for that user within the
  hour. One migration, a few lines, still nothing per-token in the database.
- **Revoke one token** — a denylist of `jti` values with a TTL matching the
  token's, in something like Redis. The claim is already there.

The first is a feature; the second and third are the price of statelessness — a
token stays valid until it expires because nothing is consulted to say otherwise.
An hour is the chosen size of that window.
