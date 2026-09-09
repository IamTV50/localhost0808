FROM ghcr.io/astral-sh/uv:0.9.26-python3.12-bookworm-slim AS build

ENV UV_COMPILE_BYTECODE=1 \
	UV_LINK_MODE=copy

WORKDIR /app

# uv.lock is the source of truth; requirements.txt is stale and unpinned. No build-system in
# pyproject.toml means the project itself is not installed, so only the dependencies land here.
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-install-project --no-dev


# Same debian and same python as the stage above, which is what lets the venv be copied as it is.
FROM python:3.12-slim-bookworm

ENV PYTHONUNBUFFERED=1 \
	PATH="/app/.venv/bin:$PATH"

WORKDIR /app

COPY --from=build /app/.venv ./.venv

# alembic.ini sets prepend_sys_path = ., so alembic only finds the app package with /app as the cwd.
COPY alembic.ini ./
COPY alembic ./alembic
COPY app ./app
COPY --chmod=0755 docker-entrypoint.sh ./

RUN useradd --create-home --uid 10001 appuser && chown -R appuser:appuser /app
USER appuser

EXPOSE 8000

# CMD and not ENTRYPOINT: the script runs `alembic upgrade head` first, and an explicit command has to be
# able to replace it whole rather than migrate on its way to a downgrade. It runs uvicorn itself - not
# python -m app, that dev entrypoint binds 127.0.0.1 with reload. --no-proxy-headers because uvicorn turns
# them on by default, and they would rewrite request.client.host from an X-Forwarded-For that carries only
# container addresses, replacing the socket peer /api/visitor falls back to.
CMD ["/app/docker-entrypoint.sh"]
