# Migrations

Alembic, in `backend/alembic/`. Run everything from `backend/`.

## Change the schema

1. Edit or add the model in `app/models/`.
2. If it is a new model, import it in `app/models/__init__.py`. Alembic compares
   `Base.metadata` against the database, and a model missing from that file looks
   to it like a table you want dropped.
3. `uv run alembic revision --autogenerate -m "short message"`
4. Open the file it wrote in `alembic/versions/` and read it. Autogenerate is a
   draft: it sees a renamed column as a drop plus an add, and it will not
   preserve the data unless you rewrite it as `op.alter_column`.
5. `uv run alembic upgrade head`

## Change the data

Autogenerate sees only the schema, so a migration that writes rows is a plain
`uv run alembic revision -m "short message"` with `op.execute(...)` written by hand,
and a downgrade that undoes it. `alembic/versions/*_seed_roles.py` is the example,
and adding a role is exactly that (see the Roles section of `docs/auth.md`). It
has to run on an empty database too, because CI's smoke test starts from one.

## The rest

```sh
uv run alembic downgrade -1     # undo the last migration
uv run alembic current          # which revision the database is on
uv run alembic history          # every revision, newest first
uv run alembic upgrade head --sql   # print the SQL instead of running it
```

The connection comes from `DATABASE_URL` in `.env` via `app/config.py`;
`alembic.ini` deliberately has no `sqlalchemy.url`.

## Deployed

Nobody runs `upgrade head` on the server. The backend image's `CMD` is `docker-entrypoint.sh`, which
runs it and then execs uvicorn, so a merge to `production` migrates the database on the way up and a
migration that cannot apply kills the container instead of serving against the wrong schema. The
cost is that rolling an image back past a migration does not work — the older image has no such
revision to start from — so `alembic downgrade` comes first, or you fix forward. See
`docs/deployment.md`.
