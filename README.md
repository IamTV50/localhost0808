# localhost0808

You're not local anymore.

A monorepo: a React SPA in `frontend/`, a FastAPI api in `backend/`, Postgres on Neon and, for shared
files, Cloudflare R2 behind it. The two halves are served from one origin, so the SPA calls the api at a
relative `/api` path and no part of this has any CORS configuration.

## Stack

| | |
| --- | --- |
| Frontend | React 19, Vite, TypeScript, react-router, Tailwind v4, shadcn/ui (New York), lucide icons |
| Backend | FastAPI, SQLAlchemy 2 async over psycopg 3, Alembic, pydantic-settings |
| Auth | JWT via pyjwt, argon2 password hashing via pwdlib |
| Database | Postgres on Neon |
| File storage | Cloudflare R2, encrypted with a key per file; optional |
| Packaging | docker compose — caddy serving the built SPA, uvicorn behind it, a cloudflare tunnel in front |

## Requirements

- **Node** `^20.19.0 || >=22.12.0` and **pnpm 10.15.1**. `corepack enable` picks up the version
  pinned in `frontend/package.json`.
- **Python 3.12** and **[uv](https://docs.astral.sh/uv/)**.
- A Postgres connection string. Neon is what this develops against.
- **Docker**, only for the container path below.

## Setup

Backend first — it owns the database, and the frontend proxies to it.

```sh
git clone <repo> && cd localhost0808

cd backend
cp .env.template .env            # paste the Neon string in, and generate a JWT secret
uv sync                          # install into .venv
uv run alembic upgrade head      # bring the schema up to date
uv run fastapi dev               # dev server on :8000, reloads on save
```

Then, in a second terminal:

```sh
cd frontend
pnpm install
pnpm dev                         # :5173, proxying /api and /f to :8000
```

Two things that will stop you otherwise:

- The api refuses to start without `DATABASE_URL` or a `JWT_SECRET_TOKEN` of at least 32 characters.
  That is deliberate; a config error should surface at boot, not on the first request.
- Registration is behind authentication, so a fresh database has nobody who can sign in.
  [`backend/docs/auth.md`](backend/docs/auth.md) carries the one-off command that seeds the first
  account.

File sharing is the one feature that needs more: an R2 bucket and five keys. Without them the api still
starts, and the file share pages say it is not available. Getting a dev bucket is step 6 of
[from zero](docs/deployment.md#from-zero).

Each package's README goes further: [`frontend/README.md`](frontend/README.md) and
[`backend/README.md`](backend/README.md).

## Environment

Up to three `.env` files, each with a committed `.env.template` beside it, and each read by exactly
one thing: `backend/.env` by the api, `frontend/.env` by the dev server (optional — only if the api
is not on `127.0.0.1:8000`), and `.env` here at the root by docker compose. Their key names overlap,
but they belong to different machines and never coexist. Which is which, and why the overlapping
values still differ, is the table in
[`docs/deployment.md`](docs/deployment.md#the-three-env-files).

## Or run with docker

The whole stack, the way it is meant to be deployed: caddy serving the built spa and proxying `/api`
and `/f` to the api container, with a cloudflare tunnel in front.

- `cp .env.template .env` and fill it in (neon url, jwt secret), with `BEHIND_CLOUDFLARE=false`
- `docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build --wait backend frontend`
  -> http://localhost:8080
- migrations are not a step: the backend container runs `alembic upgrade head` before uvicorn

The build override builds both images locally. Without it, compose pulls them from ghcr, which needs
access to this repo's packages. Leave `TUNNEL_TOKEN` empty locally; add it and drop the service names to
run the tunnel too. See
[`docs/deployment.md`](docs/deployment.md) for the deployed shape and everything still owed. Deploying it
somewhere new starts at [from zero](docs/deployment.md#from-zero).

## The docs

| doc | what it is |
| --- | --- |
| [`CLAUDE.md`](CLAUDE.md) | the conventions all of this is held to |
| [`frontend/README.md`](frontend/README.md) | running, testing and building the frontend |
| [`frontend/docs/structure.md`](frontend/docs/structure.md) | where a frontend file goes — read before adding one |
| [`backend/README.md`](backend/README.md) | running and testing the backend |
| [`backend/docs/structure.md`](backend/docs/structure.md) | the backend's layers, its api surface, its database |
| [`backend/docs/auth.md`](backend/docs/auth.md) | how sessions, tokens and the login limits work |
| [`backend/docs/shares.md`](backend/docs/shares.md) | how file sharing stores, serves and deletes a file |
| [`backend/docs/migrations.md`](backend/docs/migrations.md) | how to add a migration |
| [`docs/deployment.md`](docs/deployment.md) | the deployed shape, the path to it from zero, and the debt against it |
| [`docs/adr/`](docs/adr/) | one file per decision that needed its reasoning kept |
| [`docs/code_debt/`](docs/code_debt/) | one file per shortcut taken on purpose, and what paying it off means |

## Skills to install

If you install skills globally (recommended), you can see them with `npx skills list -g`.

### Local skills (no install needed)

- (UI/UX) boxy-minimal-ui
- (UI/UX) warm-mono-pallete

### From [skills.sh](https://www.skills.sh/)

- (BE) [backend-patterns](https://www.skills.sh/affaan-m/ecc/backend-patterns)
- (BE) [sqlalchemy-orm](https://www.skills.sh/bobmatnyc/claude-mpm-skills/sqlalchemy-orm)
- (BE) [fastapi-templates](https://www.skills.sh/wshobson/agents/fastapi-templates)
- (BE) [python-performance-optimization](https://www.skills.sh/wshobson/agents/python-performance-optimization)
- (FE) [vercel-react-best-practices](https://www.skills.sh/vercel-labs/agent-skills/vercel-react-best-practices)
- (FE) [frontend-design](https://www.skills.sh/anthropics/skills/frontend-design)
- (FE) [ui-ux-pro-max](https://www.skills.sh/nextlevelbuilder/ui-ux-pro-max-skill/ui-ux-pro-max)
- (FE) [shadcn](https://www.skills.sh/shadcn-ui/ui/shadcn)
- (docs) [documentation-writer](https://www.skills.sh/github/awesome-copilot/documentation-writer)
