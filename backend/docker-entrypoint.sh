#!/bin/sh
# The container's default command: migrate, then serve. An explicit command replaces this whole script,
# so `docker compose run --rm backend alembic downgrade -1` still downgrades instead of upgrading first.
# set -e is what stops a failed migration from starting a server against a schema it does not match.
set -e

alembic upgrade head

# exec, so uvicorn is pid 1 and still receives docker's stop signal.
exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --no-proxy-headers
