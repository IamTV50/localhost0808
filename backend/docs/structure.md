# Backend structure

FastAPI, managed by `uv`. Postgres on Neon through SQLAlchemy.

```
backend/
    pyproject.toml               dependency manifest — uv owns it, edit via `uv add`
    uv.lock                      resolved versions, committed
    requirements.txt             direct dependencies, by hand; uv.lock is the real source of truth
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
            dependencies.py      shared FastAPI dependencies (`CurrentUserDep`)
            health.py
            user.py
            auth.py
            visitor.py
            note.py
        dto/                     pydantic request/response models
        services/                business logic
        models/                  SQLAlchemy ORM models — the tables, one file each
            __init__.py          imports every model; this is what alembic reads
            user.py
            note.py
        lib/                     adapters for systems outside this process
            db/
                base.py          the declarative base every model inherits
                session.py       engine, session factory, `SessionDep`
        utils/                   pure helpers
            password.py          argon2 hash and verify
            token.py             JWT encode and decode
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
  *connection* and stays two files forever, while `models/` is the *domain* and gains a file with
  every resource. Adding a resource touches `models` → `dto` → `services` → `routes`, and those
  four read better at one level. The only coupling is `lib/db/base.py`, which models import.
- **`dto/`** is pydantic only. Separate models per direction when they differ
  (`ThingCreate`, `ThingRead`); never reuse an ORM model as a response type.
- **`lib/`** wraps a system outside this process, and holds only the plumbing to reach it:
  `lib/db` today, `lib/storage` or `lib/mail` tomorrow. Changing vendor should touch one folder
  and no domain code.
- **`utils/`** imports nothing from the app. If a helper needs a session or a request, it is a
  service, not a util.

## Adding a resource

1. `models/thing.py` — the table.
2. `dto/thing.py` — what goes in and out.
3. `services/thing.py` — the operations.
4. `routes/thing.py` — the endpoints, then one line in `routes/__init__.py`.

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

## Running it

```sh
cd backend
cp .env.template .env            # paste the Neon string in, and generate a JWT secret
uv sync                          # install into .venv
uv run alembic upgrade head      # bring the schema up to date
uv run python -m app             # dev server on :8000, reloads on save
```

The app refuses to start without `DATABASE_URL` or a 32-character `JWT_SECRET_TOKEN` — that is
deliberate; a config error should surface at boot, not on the first request.

**Use `python -m app`, not `fastapi dev`.** On Windows every database call fails under
`fastapi dev` with `InterfaceError: Psycopg cannot use the 'ProactorEventLoop'`, and the connection
string has nothing to do with it — psycopg's async mode needs a selector loop, and the policy has to
be set before uvicorn starts one. `app/__main__.py` is that one line of setup and nothing else.
