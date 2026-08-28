# Backend structure

FastAPI, managed by `uv`. Postgres on Neon through SQLAlchemy.

```
backend/
    pyproject.toml               dependency manifest — uv owns it, edit via `uv add`
    uv.lock                      resolved versions, committed
    requirements.txt             exported from uv.lock for anything that can't read the lock
    .env                         real secrets, never committed
    .env.template                the same keys with empty values, committed
    docs/                        this file and anything else explaining the backend
    app/
        main.py                  the ASGI app: config + routers, no logic
        config.py                every environment variable, read exactly once
        routes/                  HTTP layer — one module per resource
            __init__.py          the only place routers are mounted
            health.py
        dto/                     pydantic request/response models
        services/                business logic
        models/                  SQLAlchemy ORM models
        lib/                     adapters for systems outside this process
            db/
                base.py          the declarative base every model inherits
                session.py       engine, session factory, `SessionDep`
        utils/                   pure helpers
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
  `routes/__init__.py` — that file is the whole API surface at a glance.
- **`services/`** holds the logic and owns the transaction. It receives a session, it never
  creates one, and it never imports from `routes/`.
- **`models/`** is SQLAlchemy only. Models never leak past a service — convert to a DTO first.
- **`dto/`** is pydantic only. Separate models per direction when they differ
  (`ThingCreate`, `ThingRead`); never reuse an ORM model as a response type.
- **`lib/`** is where a third-party system is wrapped: `lib/db` today, `lib/storage` or
  `lib/mail` tomorrow. Swapping the vendor should touch one folder.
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

## Running it

```sh
cd backend
cp .env.template .env            # then paste the Neon connection string in
uv sync                          # install into .venv
uv run fastapi dev               # finds app/main.py, reloads on save
```

The app refuses to start without `DATABASE_URL` — that is deliberate; a config error should
surface at boot, not on the first request.
