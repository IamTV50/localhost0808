# Auth

Username and password in, a session out. Every login is a row in `sessions`, and two signed
tokens name it: a short access token in the body, and a refresh token in a cookie. A token is
only as good as its row, so a session can be ended from the server at any time, by revocation or
a password change. Why it is shaped this way is
[ADR 11](../../docs/adr/0011-sessions-are-rows-that-end-but-stay.md).

## Sessions

`app/models/session.py`, `UserSession`. One row per login:

| column | what it holds |
| --- | --- |
| `remember` | whether "remember me for 30 days" was ticked |
| `user_agent`, `ip` | the login's `User-Agent` (cut to 512) and `client_ip()` |
| `date_created` | the login |
| `date_last_used` | the last request, written at most once a minute (`TOUCH_INTERVAL`) |
| `date_expires` | the hard deadline, fixed at login: 12 hours on, or 30 days when remembered |
| `is_expired` | false until the session ends, however it ends |
| `date_expired` | when it ended |
| `date_revoked` | when it was ended on purpose; null for one that only lapsed |

**Rows are never deleted.** An ended session keeps its row with `is_expired` set, so the table is
also the record of who signed in, from where, and how each session ended. A lapsed session has
`date_expired` at the moment it actually lapsed, not when that was noticed, and no `date_revoked`.
A revoked one has both, at the moment of revocation. Deleting a user takes their rows with them,
through the foreign key's `ON DELETE CASCADE`.

### Lifetimes

| | not remembered | remembered |
| --- | --- | --- |
| cookie | browser-session: dies with the browser | `Max-Age` up to `date_expires` |
| idle timeout | 60 minutes since `date_last_used` | none |
| cap | 12 hours since login | 30 days since login |

The constants are in `app/services/sessions.py`: `IDLE_TIMEOUT`, `SESSION_MAX_AGE`,
`REMEMBER_MAX_AGE`. A remembered session has no idle timeout, because an hour of quiet would undo
the remembering. It lasts its 30 days whether it is used or not.

A session is **live** while `is_expired` is false, `date_expires` has not passed and, unless it is
remembered, `date_last_used` is under an hour old. Nothing flags a row the moment it lapses, so
no read trusts the flag alone. `live()` checks the deadlines too. The flag catches up on writes:
a refused refresh marks its own row, and every login and refresh runs `sweep()`, one `UPDATE` that
flags whatever else has lapsed. There is no scheduler.

## The tokens

Both are HS256 JWTs signed with `JWT_SECRET_TOKEN`, with the same claims:

```json
{ "sub": "<user uuid>", "typ": "access", "sid": "<session uuid>", "jti": "<uuid>", "iat": 0, "exp": 0 }
```

| | access | refresh |
| --- | --- | --- |
| `typ` | `"access"` | `"refresh"` |
| `exp` | 15 minutes (`ACCESS_TOKEN_TTL`), never past `date_expires` | the session's next deadline |
| travels as | `Authorization: Bearer`, held in `sessionStorage` by the frontend | the `l0808_refresh` cookie |
| accepted by | every route behind `CurrentUserDep` or `CurrentSessionDep` | `POST /api/auth/refresh` and `/logout` |

- **`sid`** names the row. Every check loads it, by primary key with its user and role joined in
  the same query, and refuses a token whose row is gone, belongs to somebody else, or is not live.
- **`typ`** keeps the two apart. Both are signed with the same key, so without it a refresh
  token could be replayed as an access token, or the reverse.
- **`jti`** is a unique id per token. The backend ignores it; the frontend keys its cached
  `/auth/me` answer on it.

Because the access check reads the row on every request, **ending a session counts at once**. The
next request from that session is a `401`, not one 15 minutes later.

### Refresh

`POST /api/auth/refresh` reads the cookie and loads its row. A live row gets `date_last_used = now`,
and the answer is a new access token in the body, with the cookie re-issued. A row that is no longer
live is marked expired and refused.

The frontend calls it when an authed request answers `401`: it refreshes once and retries, and only
a refused refresh signs the tab out (`frontend/docs/structure.md`). It also calls it on every load
that has no live token, which is what keeps a reload signed in and opens a new tab already signed
in. "Active" means made an api call: every authenticated request moves `date_last_used`, so the idle
hour runs from the last request, not the last refresh. It writes only when the stored value is a minute
old or more, so a busy page costs one `UPDATE` a minute, not one per request.

### When the session ends

The access token's `exp` is not the end of the session. It is replaced every 15 minutes, and only when
a request meets a 401. The session's end is its next deadline: an hour after the last request, or
`date_expires` when remembered, whichever comes first. Every authenticated answer with a body says so in
an `X-Session-Expires` header, an ISO timestamp, and so do login and refresh. A route that builds its own
`Response`, like every 204 here, does not carry it, because FastAPI only merges a dependency's headers into
a response it builds itself. The frontend keeps the latest value (`lib/sessionEnd.ts`), and the home page
counts down to it.

### The preview token

A third JWT, signed with the same key, and not a login. `<img>` and `<video>` cannot send a bearer, so
`POST /api/shares/{share_id}/preview` puts one in a url instead:

```json
{ "aud": "share-preview", "sub": "<share uuid>", "uid": "<owner uuid>", "exp": 0 }
```

It opens one share's `/content`, for its owner, for five minutes, and anything wrong with it is the share's
ordinary 404. `aud` keeps it apart from the other two in both directions: PyJWT refuses a token that carries an
audience nobody asked for, and the preview check asks for this one. It names no session, so revoking one does not
end it early. `docs/shares.md` covers the rest.

### The cookie

`HttpOnly; Secure; SameSite=Strict; Path=/api/auth`, plus `Max-Age` for a remembered session only.

- **`HttpOnly`**: no script reads it. A stolen access token lives 15 minutes and cannot renew
  itself, and revoking its session ends it sooner.
- **`SameSite=Strict`** is the csrf defence. It works because the frontend and the api share
  one origin (caddy in production, the vite proxy in dev; ADR-0003). Refresh is `POST` only and
  answers in the body, which a cross-site page cannot read either way.
- **`Path=/api/auth`**: the cookie only rides along to login, refresh, logout and `/me`, and
  `/me` ignores it. A `__Host-` prefix would demand `Path=/`, so the cookie goes without one.
- **`Secure`**: browsers accept it over plain http on `localhost`, so dev works, but not on a LAN
  address. Opening the dev server from another device keeps no refresh cookie, and that session
  ends with its first access token.

## Ending sessions

| how | what ends |
| --- | --- |
| `POST /api/auth/logout` | the session the cookie names; the cookie is expired. Needs no token |
| `DELETE /api/users/{user_id}/sessions/{session_id}` | that one session of yours |
| `DELETE /api/users/{user_id}/sessions` | every session of the user, this one included |
| the same with `?keep_current=true` | every session of the user but the one asking |
| `PATCH /api/users/{user_id}/password` | every session of yours, this one included |
| `PATCH /api/users/{user_id}/password/reset` | every session of that user |

`GET /api/users/{user_id}/sessions` lists your live sessions, newest use first, with `current` on
the one asking. Listing and revoking one session are your own account only, admins included, and
somebody else's id answers `404 user not found`. Revoking all is your own account, or anybody's for an
admin, and a guest naming somebody else gets a `403`. A password change ends the session that made
it too, so the frontend sends you to log in with the new password. A change and the sessions it
ends land in one commit.

`GET /api/users` says per row whether the user has a live session (`active`), from an `EXISTS`
over the same `live()` condition.

Every rejection - expired, wrong signature, wrong `typ`, a session that ended or is gone, a
refresh with no cookie, garbage - returns the same `401 {"detail": "invalid or expired token"}`. A bad login is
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
the user is loaded through the token's live session or the request is rejected.
`CurrentSessionDep` hands over the session row itself, which is how the sessions
routes know which one is asking. `GET /api/auth/me` is the example, and is what the
frontend calls to check a stored token.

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
| `DELETE /api/users/{user_id}/sessions` | yourself, or anybody for an admin |
| `GET /api/users/{user_id}/sessions`, `DELETE .../sessions/{session_id}` | yourself only, admins included |
| `/api/shares/{share_id}` and everything under it | its owner only, admins included; anybody else gets `404` |
| `GET /f/{public_id}` | anybody at all, with no login, when its owner made it public |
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

- **Retention** - ended rows are kept for the record and never deleted, so the table only grows.
  Pruning them after a window, 90 days suggested, nightly with `pg_cron` or beside the login sweep, is
  [code debt](../../docs/code_debt/ended-sessions-are-never-pruned.md).
- **Rotating the refresh token** - every refresh already re-signs it. Refusing a refresh token older
  than the latest one issued for its session would also catch a stolen cookie being replayed. It needs
  the latest `jti` stored on the row.
