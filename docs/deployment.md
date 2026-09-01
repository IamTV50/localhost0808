# Deployment

**Draft.** Nothing here has been run against a real server. The VPS does not exist yet, the domain is not
bought, and the `production` git branch has not been created. This describes the shape the deployment is
built for and records what is still owed; expect it to be rewritten the first time it meets a real box.

What is true today: the app is packaged, and the stack comes up locally with `docker compose up -d`.

## What gets deployed

Three containers from one `docker-compose.yml` at the repo root.

| service | image | what it is |
| --- | --- | --- |
| `backend` | built from `backend/` | uvicorn running `app.main:app` on :8000, published nowhere |
| `frontend` | built from `frontend/` | caddy serving the built SPA, and proxying `/api` to `backend:8000` |
| `cloudflared` | `cloudflare/cloudflared:latest` | the tunnel to Cloudflare's edge; no inbound ports |

The database is not one of them. Postgres lives on Neon and is reached over the network, so there is no
volume, no backup job, and nothing on the box holding state.

## Where it runs

A netcup VPS nano G11s: 2 GB RAM, 2 vCPU. Docker and the compose plugin, a checkout of this repo, and a
`.env` beside it. Nothing else.

## How traffic arrives

```
browser
  -> cloudflare edge          tls, dns, sets X-Forwarded-For
  -> cloudflared              outbound tunnel, no inbound port on the vps
  -> caddy      :80           static files, or /api/* onward
  -> uvicorn    :8000         fastapi
  -> neon                     postgres, over tls
```

The firewall story is that there is nothing to firewall. cloudflared dials *out* to Cloudflare and the
tunnel runs over that connection, so no port is open to the internet. The only published port in compose is
`127.0.0.1:8080:80`, bound to loopback, which exists for local testing and for `ssh -L 8080:localhost:8080`
when something needs looking at on the server. The backend publishes nothing at all and is reachable only
through caddy.

## Why there is one origin and no CORS

The SPA calls the API at a relative `/api` path and the backend has no CORS middleware. Caddy is what makes
that true in production, exactly as the vite proxy does in dev. This is the load-bearing decision of the
whole setup and the reasoning is in [ADR-0003](adr/0003-one-origin-behind-caddy.md). The short version: one
hostname, no CORS config, no API URL anywhere in the browser bundle, so the same frontend image is correct
on any host.

## Environment

One file, `.env` at the repo root on the server, copied from `.env.template` and filled in by hand.
Compose reads it for the backend container and for `TUNNEL_TOKEN`. It is gitignored, it is never baked into
an image, and `.dockerignore` in both packages keeps stray `.env` files out of the build context.

Env changes are rare, so they are a manual job and that is fine:

```sh
ssh user@vps
cd localhost0808
vim .env
docker compose up -d          # recreates whatever changed
```

`chmod 600 .env`. Secrets sit in it in plaintext, which is the accepted state for now.

Note that this only works for *runtime* variables, which is everything here. It would not work for a
`VITE_*` variable - those are inlined into the JS bundle at build time and would need an image rebuild.
This is one of the reasons the frontend has no environment of its own in production.

### The three env files

There are three, and the key names overlap, which makes it look like duplication. It is not: they belong
to different machines and never coexist. A dev machine has the bottom two; the server has only the top one.

| file | read by | when |
| --- | --- | --- |
| `.env` (root) | compose - the backend container, and `TUNNEL_TOKEN` | `docker compose up` |
| `backend/.env` | pydantic-settings, through `env_file` in `app/config.py` | `uv run python -m app` |
| `frontend/.env` | `loadEnv` in `vite.config.ts` | `pnpm dev` |

Where the names do overlap the values cannot match anyway. `TRUSTED_PROXY_HOPS` is `0` reached directly
and `2` behind cloudflared and caddy, and `DATABASE_URL` names whichever Neon branch that particular
environment talks to.

Two keys are deliberately one-sided. `DATABASE_URL_FOR_CLAUDE` is in `backend/.env` and absent from the
root template: it is an agent-only Neon branch the app never reads, and it has no business on a server -
which is also the reason compose does not simply point `env_file` at `backend/.env` and save a file.
`TUNNEL_TOKEN` is in the root file only, because it configures the cloudflared container rather than the
app.

`frontend/.env` never reaches the server in any form. The frontend image takes no build arguments and its
container holds no environment at all; `VITE_DEV_API_TARGET` configures the dev server and nothing else.

## First deploy

Not yet performed. The intended sequence:

```sh
# on the vps
git clone <repo> && cd localhost0808
git checkout production           # branch does not exist yet
cp .env.template .env && chmod 600 .env
vim .env                          # neon url, jwt secret, tunnel token

docker compose build              # see the memory note in the debt section
docker compose run --rm backend alembic upgrade head
docker compose up -d
```

Then point the tunnel at `http://frontend:80` in the Cloudflare Zero Trust dashboard. Token-mode tunnels
carry their ingress config from the dashboard, which is why no tunnel config file lives in this repo.

## Updating

```sh
git pull
docker compose up -d --build
```

Add `docker compose run --rm backend alembic upgrade head` before it whenever the pull brought a migration.

## Migrations

They do not run by themselves, on purpose. Nothing in `main.py` touches the schema at startup, so a bad
deploy cannot migrate the database on its way down.

```sh
docker compose run --rm backend alembic upgrade head
```

## Checking it worked

```sh
curl localhost:8080/api/health        # the app is up
curl localhost:8080/api/health/db     # neon is reachable; 503 if not
```

Then load the site through the real hostname and log in, which is the only thing that exercises the whole
chain end to end.

## Rolling back

There is no image registry and nothing is tagged, so rollback is a git operation:

```sh
git checkout <known-good-sha>
docker compose up -d --build
```

Which means it is as slow as a build. Migrations do not roll back with it; `alembic downgrade` is a separate
and deliberate decision.

## The visitor IP on the index page

`GET /api/visitor` shows the caller's IP, and `backend/app/services/visitor.py` resolves it with
`TRUSTED_PROXY_HOPS`: at `0` it reads the socket peer, otherwise it counts that many entries from the right
of `X-Forwarded-For`, because anything further left can be forged by the client.

Deployed, every request reaches the backend from a container, so **leaving it at `0` would display a docker
internal address to every visitor**. The chain adds two hops the app should trust - Cloudflare's edge sets
`X-Forwarded-For` with the real client, cloudflared passes it along, and caddy's `reverse_proxy` appends its
own peer - so the backend should see `X-Forwarded-For: <client>, <cloudflared>`, and `TRUSTED_PROXY_HOPS=2`
should select the client.

**That is reasoned, not measured**, and it is the kind of thing that is quietly wrong until someone looks.
The template ships `2`; confirm it on the first deploy by loading the page and checking the IP against
something like `curl ifconfig.me` from the same machine. If it is off by one, the value is wrong, not the
code. Locally the number is meaningless - there is no Cloudflare edge in the chain.

## Todo and debt

Everything that has to happen before this is a real deployment, roughly in order.

**Blocking a first deploy**

- The VPS does not exist. Buy it, harden it: non-root user, key-only ssh, unattended upgrades.
- The domain is not bought (porkbun is the likely registrar) and its nameservers are not delegated to
  Cloudflare, which token-mode tunnels need.
- The tunnel does not exist. Create it in Zero Trust, put the token in `.env`, point ingress at
  `http://frontend:80`.
- The `production` git branch does not exist.
- The first account has to be created out of band. `/api/users/register` is behind authentication, so
  a fresh database has nobody who can sign in to use it; `backend/docs/auth.md` carries the one-off
  command that seeds it.
- Neon's `production` branch is empty and nothing points at it. Decide whether the deployment uses it or
  keeps sharing `main`, then run the migrations against whichever it is.
- Confirm the stack survives a reboot. `restart: unless-stopped` should cover it once docker itself is
  enabled at boot; verify rather than assume.

**Known weak spots**

- **Building on a 2 GB box is the sharpest edge here.** `vite build` and `tsc -b` want most of a gigabyte,
  and on an update they run while the old containers are still up. Add swap before the first build, or
  accept an OOM. The real fix is the next item.
- No CI. Images are built on the server from source, which makes every deploy slow and every rollback a
  rebuild. The follow-up issue covers a GitHub Actions workflow building to GHCR and a compose file that
  pulls tagged images instead of building. That also removes the memory problem above entirely.
- `TRUSTED_PROXY_HOPS=2` is unverified. See above.
- `cloudflare/cloudflared:latest` is unpinned, so a `docker compose pull` can change it underneath you.
  The two built images pin their bases by tag (`node:22-alpine`, `caddy:2-alpine`,
  `python:3.12-slim-bookworm`, uv `0.9.26`), which is looser than a digest but is not `latest`.
- Secrets are plaintext in `.env`, with no rotation story and no secret manager.
- No rate limiting anywhere, on an API that is about to be publicly reachable. `/api/auth/login` is the
  one that matters, and closing registration made it the only remaining account oracle - the argon2
  timing gap described in `backend/docs/auth.md` is now worth closing too.
- No log aggregation and no alerting. `docker compose logs` is the whole story; json-file logs are capped at
  10 MB x 3 per service so they cannot fill the disk.
- No uptime monitoring. `/api/health/db` is a ready-made endpoint for one.
- No automated tests to gate a deploy - testing is by hand today, and this does not change that.
- Backups are whatever Neon's plan provides. Confirm the retention window, and that a restore has actually
  been tried.
