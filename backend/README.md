# Backend

The api: FastAPI, managed by [uv](https://docs.astral.sh/uv/), reaching Postgres on Neon through
SQLAlchemy 2 async over psycopg 3. Everything is mounted under `/api`, except the public file links at
`/f`. There is no CORS middleware,
deliberately — the api is only ever reached from one origin.

## Requirements

Python 3.12 (`.python-version`, and `requires-python = ">=3.12"`) and `uv`, which owns the
virtualenv and resolves from `uv.lock`. `requirements.txt` is unpinned and not installed from; it is kept only as
a plain reading of the direct dependencies.

## Setup

```sh
cp .env.template .env            # paste the Neon string in, and generate a JWT secret
uv sync                          # install into .venv
uv run alembic upgrade head      # bring the schema up to date
uv run fastapi dev               # dev server on :8000, reloads on save
```

`uv run` does not need an activated virtualenv. `uv run python -m app` is an equivalent
entrypoint — same host, same port, same reloader.

**On Windows, keep the reloader on.** psycopg's async mode refuses the `ProactorEventLoop` that
Windows defaults to, and uvicorn only builds the `SelectorEventLoop` it needs when it is reloading
or running more than one worker. Both commands above reload, so both are fine; what fails is a bare
`uv run uvicorn app.main:app`, with `InterfaceError: Psycopg cannot use the 'ProactorEventLoop'` on
a perfectly good connection string. The longer version is in
[`docs/structure.md`](docs/structure.md#running-it).

Two things that will stop you otherwise:

- The app refuses to start without `DATABASE_URL` or a `JWT_SECRET_TOKEN` of at least 32 characters.
  That is deliberate; a config error should surface at boot, not on the first request.
- Registration is behind authentication, so a fresh database has nobody who can sign in.
  [`docs/auth.md`](docs/auth.md) carries the one-off command that seeds the first account.

The `R2_*` keys and `SHARE_MASTER_KEY` are optional. Without them the app starts with file sharing off and
says so in one log line. [`docs/shares.md`](docs/shares.md#on-and-off) has the details. The keys in
`backend/.env` are the dev bucket's, never production's.

## The database

Postgres on Neon, in branches. `DATABASE_URL` is `main`, the shared branch the app develops against:
read from it and run migrations against it, and send anything that writes rows to the
`claudes-playground` branch instead, which `DATABASE_URL_FOR_CLAUDE` points at and which can be
reset whenever. Override the variable for that one process rather than editing `.env`.

`GET /api/health/db` runs `SELECT 1` and is the fastest way to tell whether the connection works; a
503 there means the query raised.

## Tests

```sh
uv sync          # pytest is a dev dependency; the image installs with --no-dev and leaves it out
uv run pytest    # everything in tests/, no server and no database
```

Every route gets a mocked session, so neither `.env` nor a running Postgres matters.
[`docs/structure.md`](docs/structure.md#tests) says what is mocked and how to write one.

## Docs

| doc | what it is |
| --- | --- |
| [`docs/structure.md`](docs/structure.md) | the layers, the api surface, paging — read before adding a file |
| [`docs/auth.md`](docs/auth.md) | how the JWT works, and what it deliberately does not do |
| [`docs/shares.md`](docs/shares.md) | how file sharing stores, serves and deletes a file |
| [`docs/migrations.md`](docs/migrations.md) | how to add a migration |
