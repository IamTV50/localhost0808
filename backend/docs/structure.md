# Backend structure

FastAPI, managed by `uv`. Postgres on Neon through SQLAlchemy.

```
backend/
    README.md                    requirements, and the four commands that get it running
    pyproject.toml               dependency manifest — uv owns it, edit via `uv add`
    uv.lock                      resolved versions, committed
    .python-version              3.12, the same floor `pyproject.toml` states
    requirements.txt             direct dependencies, by hand; uv.lock is the real source of truth
    Dockerfile                   the deployed image; builds from uv.lock, runs docker-entrypoint.sh
    docker-entrypoint.sh         the image's CMD: `alembic upgrade head`, then exec uvicorn
    .dockerignore                keeps `.venv/` and any `.env` out of the build context
    .env                         real secrets, never committed
    .env.template                the same keys with empty values, committed
    alembic.ini                  alembic config; deliberately has no database URL
    alembic/                     migrations — see docs/migrations.md
        env.py                   points alembic at the app's engine and metadata
        versions/                one file per migration, committed
    docs/                        this file and anything else explaining the backend
        structure.md             you are here
        auth.md                  how the JWT works and what it deliberately does not do
        migrations.md            how to add a migration
    app/
        __main__.py              dev server entrypoint — `uv run python -m app`
        main.py                  the ASGI app: config + routers, no logic
        config.py                every environment variable, read exactly once
        routes/                  HTTP layer — one module per resource
            __init__.py          the only place routers are mounted
            dependencies.py      shared FastAPI dependencies (`CurrentUserDep`, `AdminUserDep`)
            health.py
            users.py
            roles.py
            auth.py
            visitor.py
            note.py
            series.py
        dto/                     pydantic models in and out; auth, note, roles, series, users, visitor, plus
                                 `fields.py`, the field rules more than one of them states
        services/                business logic; the same six, plus `rate_limit.py`, which has no dto
        models/                  SQLAlchemy ORM models — the tables, one file each
            __init__.py          imports every model; this is what alembic reads
            user.py
            role.py
            note.py
            series.py
        lib/                     adapters for systems outside this process
            db/
                __init__.py      re-exports `Base`, `engine`, `session_factory` and `SessionDep`
                base.py          the declarative base every model inherits
                session.py       engine, session factory, `SessionDep`
        utils/                   pure helpers
            password.py          argon2 hash and verify
            token.py             JWT encode and decode
            cursor.py            pagination cursor encode and decode
```

## The layering rule

Imports flow one way only:

```
routes  →  services  →  lib, models
   ↘         ↓
     dto ← utils
```

- **`routes/`** parses input, calls one service, returns a DTO. No queries, no business rules.
  Every module exposes a `router = APIRouter(prefix=..., tags=[...])` and gets mounted in
  `routes/__init__.py` — that file is the whole API surface at a glance. `dependencies.py` is the
  exception that carries no router: FastAPI dependencies shared by more than one module live there.
- **`services/`** holds the logic and owns the transaction. It receives a session, it never
  creates one, and it never imports from `routes/`.
- **`models/`** is SQLAlchemy only. Models never leak past a service — convert to a DTO first.
  It sits beside `dto/` and `services/` rather than inside `lib/db/` on purpose: `lib/db` is the
  *connection* and stays a fixed handful of files, while `models/` is the *domain* and gains a file
  with every resource. Adding a resource touches `models` → `dto` → `services` → `routes`, and those
  four read better at one level. The only coupling is `lib/db/base.py`, which models import.
- **`dto/`** is pydantic only. Separate models per direction when they differ
  (`ThingCreate`, `ThingRead`); never reuse an ORM model as a response type.
- **`lib/`** wraps a system outside this process, and holds only the plumbing to reach it:
  `lib/db` today, `lib/storage` or `lib/mail` tomorrow. Changing vendor should touch one folder
  and no domain code.
- **`utils/`** imports nothing from the app. If a helper needs a session or a request, it is a
  service, not a util.

## The API surface

`routes/__init__.py` mounts every router under `/api`. What that comes to:

| router | endpoints |
| --- | --- |
| `health` | `GET /api/health`, `GET /api/health/db` |
| `auth` | `POST /api/auth/login`, `GET /api/auth/me` |
| `users` | `GET` and `DELETE /api/users`, `POST /api/users/register`, `GET` and `PATCH /api/users/{user_id}`, `PATCH /api/users/{user_id}/password`, `PATCH /api/users/{user_id}/password/reset`, `PATCH /api/users/{user_id}/role` |
| `roles` | `GET /api/roles` |
| `notes` | `GET` and `POST /api/notes`, `GET`, `PATCH` and `DELETE /api/notes/{note_id}` |
| `series` | `GET` and `POST /api/series`, `GET`, `PATCH` and `DELETE /api/series/{series_id}` |
| `visitor` | `GET /api/visitor` |

Everything except `health`, `visitor` and `POST /api/auth/login` needs a bearer token — registration
included, which is why a fresh database has nobody who can sign in. `docs/auth.md` covers what the
token is, and what it deliberately is not. Managing users and listing roles additionally needs an
admin's token (`AdminUserDep`); its Roles section lists exactly which endpoints and how roles are
added.

## Adding a resource

1. `models/thing.py` — the table.
2. `dto/thing.py` — what goes in and out.
3. `services/thing.py` — the operations.
4. `routes/thing.py` — the endpoints, then one line in `routes/__init__.py`.

A url is a plural collection, and a single item nests under an id: `/api/users` and
`/api/users/{user_id}`. Module file names are not held to that — `routes/note.py` serves
`/api/notes` — so spell a resource the way its existing siblings spell it rather than converting
one layer on its own.

A file that outgrows itself becomes a package with an `__init__.py` that re-exports — same
escalation the frontend uses.

## Conventions

- Python is 4 spaces (`.editorconfig`), everything else in the repo is tabs.
- Absolute imports from the `app` package (`from app.services import thing`), never relative.
- Type hints on every function signature.
- Config is read in `config.py` and nowhere else — no `os.environ` in a route or a service.
- Every route declares an explicit response DTO. The exception is a route that returns only a status
  code, or a single trivial field — `health` stays a bare `dict[str, str]`; anything a client
  actually parses gets a model.

## Database

Postgres on Neon, reached with SQLAlchemy 2.0 async over psycopg 3.

- `config.py` reads `DATABASE_URL` and rewrites the scheme to `postgresql+psycopg://`, so the
  string from the Neon dashboard can be pasted in verbatim — keep its `?sslmode=require`.
- The engine sets `pool_pre_ping` and a 300s `pool_recycle`, because Neon suspends an idle compute
  and drops its connections, and disables psycopg's prepared statements, because Neon's `-pooler`
  endpoint is PgBouncer in transaction mode and cannot carry them between statements.
- A route asks for a session by annotating a parameter `SessionDep`. The session is opened per
  request and closed with it; **nothing commits for you** — the service that made the change calls
  `await session.commit()`.
- `GET /api/health/db` runs `SELECT 1` and is the fastest way to tell whether the connection works.
  A 503 there means the query raised — on Windows the usual cause is the event loop, not Neon (see
  *Running it*).
- Schema changes go through Alembic. See `docs/migrations.md`.

### Paging a list

A list endpoint pages by **keyset cursor**, not by offset. `GET /api/notes` is the worked example:
`?limit=&cursor=`, answering `{ items, next_cursor }`, with `next_cursor` null exactly when the page
is the last one. `GET /api/users` is the same shape over `date_created`, and the table that reads it
walks back by remembering the cursors it has already used rather than by asking for a page number.
`GET /api/series` adds `?q=`, a case-insensitive substring of the title, and its key leads with
`bookmarked` so the bookmarked ones pin to the top.

Offset would be simpler and is wrong here. The list is ordered by `date_last_updated`, which changes
whenever a row is written, so a save between two page requests shifts every row below it - the
reader gets one note twice and never sees another. A cursor names a *row* rather than a *position*,
so the boundary survives the reshuffle.

Three things make it work, and a new list endpoint needs all three:

- the sort is **total** - the sort key then `id DESC`, because a cursor cannot name a position in
  an order that ties. Notes sort on `date_last_updated`, users on `date_created`, series on
  `bookmarked` then `date_last_updated` - every key descending, so one tuple comparison still says
  "after this row".
- the query asks for `limit + 1` rows and returns `limit` of them, so whether a next page exists is
  known without a second `COUNT`.
- an index matches the sort, or every page sorts the whole table to return a screenful. See
  `ix_notes_user_id_recency`, `ix_users_recency` for the users list, and `ix_series_user_id_order`.

The cursor is opaque - base64 of the sort key, encoded by `utils/cursor.py` - so a client cannot
build one and the key can change without breaking the API. A cursor that does not decode is a `400`.

## Running it

The commands are in [the README](../README.md). What belongs here is why one of them is what it is.

The app refuses to start without `DATABASE_URL` or a 32-character `JWT_SECRET_TOKEN` — that is
deliberate; a config error should surface at boot, not on the first request.

**On Windows the dev server has to reload.** psycopg's async mode refuses the
`ProactorEventLoop` Windows defaults to, and raises `InterfaceError: Psycopg cannot use the
'ProactorEventLoop'` on a perfectly good connection string. uvicorn chooses the loop by whether it
needs a subprocess — `reload or workers > 1` — and builds a `SelectorEventLoop` when it does. Both
documented commands reload, so both work; a bare `uvicorn app.main:app` on Windows is what fails.

`app/__main__.py` also sets the selector policy by hand. That predates the loop factory above and is
now belt-and-braces: uvicorn passes its own `loop_factory` to `asyncio.run`, which a policy no
longer influences.

### In a container

The image runs `uvicorn app.main:app --host 0.0.0.0 --port 8000` — no reload and one worker, which
is exactly the combination that would fail on Windows and is fine here, because Linux has no quarrel
with the default loop. The dev commands stay dev-only regardless: they bind `127.0.0.1`, which
nothing outside the container could reach, and they turn on the reloader. One worker is also what
the login rate limit counts on: its counters live in process memory, so a second worker would
double it without a word. See `docs/auth.md`.

It reaches uvicorn through `docker-entrypoint.sh`, which runs `alembic upgrade head` first, so a
schema change ships with the code that needs it. `set -e` there means a failed migration kills the
container rather than serving against a schema it does not match, and `exec` keeps uvicorn at pid 1
so it still gets docker's stop signal. It is the image's `CMD` and not its `ENTRYPOINT`, so an
explicit command replaces the script whole rather than migrating on its way to something else, and
`docker compose run --rm backend alembic downgrade -1` still downgrades. All of it works because
the image keeps `alembic.ini`, `alembic/` and the `app` package together under the `/app` working
directory that `prepend_sys_path = .` needs.

Config arrives as real environment variables from compose rather than through the `.env` file that
`config.py` names, and pydantic-settings prefers those anyway. The whole deployed shape is in
`docs/deployment.md`.
