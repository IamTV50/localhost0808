# Deployment

**Draft.** Nothing here has been run against a real server. The VPS does not exist yet and the domain is
not delegated. This describes the shape the deployment is built for and records what is still owed; expect
it to be rewritten the first time it meets a real box.

What is true today: the app is packaged, CI builds and publishes both images, smoke-tests them and ships
them to the box, and the `production` branch exists. The step-by-step runbook for the first deploy is
`DEPLOYMENT.md` at the repo root, which is deliberately uncommitted; this file is the shape and the
reasoning.

## What gets deployed

Three containers from one `docker-compose.yml` at the repo root. Nothing is built on the server - see
[ADR-0004](adr/0004-images-built-in-ci-and-pulled-by-the-vps.md).

| service | image | what it is |
| --- | --- | --- |
| `backend` | `ghcr.io/iamtv50/localhost0808-backend` | uvicorn running `app.main:app` on :8000, published nowhere |
| `frontend` | `ghcr.io/iamtv50/localhost0808-frontend` | caddy serving the built SPA, and proxying `/api` to `backend:8000` |
| `cloudflared` | `cloudflare/cloudflared:latest` | the tunnel to Cloudflare's edge; no inbound ports |

Both are tagged `production`, which moves with the branch, and `sha-<short>`, which does not.
`IMAGE_TAG` in `.env` chooses between them and defaults to `production`.

The database is not one of them. Postgres lives on Neon and is reached over the network, so there is no
volume, no backup job, and nothing on the box holding state.

## Where it runs

A netcup VPS nano G11s: 2 GB RAM, 2 vCPU. Docker and the compose plugin, a checkout of this repo, and a
`.env` beside it. Nothing else.

## How traffic arrives

```
browser
  -> cloudflare edge          tls, dns, sets CF-Connecting-IP
  -> cloudflared              outbound tunnel, no inbound port on the vps; does not pass X-Forwarded-For on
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
nano .env
docker compose pull
docker compose up -d --force-recreate
```

**`docker compose pull` first, and this is the part that bites.** `deploy-to-vps.yml` runs with
`IMAGE_TAG=sha-<short>` set in its shell environment, which compose prefers over `.env`, so the deploy
pulls and runs that immutable tag. Your own ssh session has no such variable and reads
`IMAGE_TAG=production` from `.env` instead - a different tag, whose local image the deploy had no reason to
fetch. Skip the pull and a manual `up -d` quietly rolls the stack back to whatever `production` was last
pulled, which is why a code change can appear not to have deployed when it did.

`--force-recreate` rather than a bare `up -d`, which recreates only what it decides has changed. An env
value whose whole job is to switch behaviour on is not worth trusting to that decision - the failure mode
is silent and looks exactly like the change not working. Unscoped, so it also restarts cloudflared and the
tunnel drops for a second or two; name the service when that matters.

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

Where the names do overlap the values cannot match anyway. `BEHIND_CLOUDFLARE` is `false` on a dev machine
and `true` on the vps, and `DATABASE_URL` names whichever Neon branch that particular environment talks to.

Two keys are deliberately one-sided. `DATABASE_URL_FOR_CLAUDE` is in `backend/.env` and absent from the
root template: it is an agent-only Neon branch the app never reads, and it has no business on a server -
which is also the reason compose does not simply point `env_file` at `backend/.env` and save a file.
`TUNNEL_TOKEN` is in the root file only, because it configures the cloudflared container rather than the
app.

`frontend/.env` never reaches the server in any form. The frontend image takes no build arguments and its
container holds no environment at all; `VITE_DEV_API_TARGET` configures the dev server and nothing else.

## First deploy

Not yet performed. `DEPLOYMENT.md` at the repo root has the full runbook; the shape of it is:

```sh
# on the vps
git clone <repo> && cd localhost0808
git checkout production
cp .env.template .env && chmod 600 .env
vim .env                          # neon url, jwt secret, tunnel token, IMAGE_TAG

echo <pat> | docker login ghcr.io -u <user> --password-stdin
docker compose pull
docker compose up -d --wait
```

The checkout is still needed - it is what carries `docker-compose.yml` - but no source is compiled on the
box, and the schema is not migrated by hand: the backend image does it on start.

Then point the tunnel at `http://frontend:80` in the Cloudflare Zero Trust dashboard. Token-mode tunnels
carry their ingress config from the dashboard, which is why no tunnel config file lives in this repo.

## Updating

Merging to `production` is the whole procedure. Three workflows run in order and none of them needs a
person:

| workflow | what it does |
| --- | --- |
| `build-and-publish.yml` | runs `checks.yml`, builds both images, pushes them to ghcr as `production` and `sha-<short>` |
| `deploy-to-vps.yml` | on a successful publish: calls `smoke.yml`, then ssh's to the box |
| `smoke.yml` | starts that exact `sha-` tag against a throwaway postgres and asks it for four urls |

The vps is never told to pull until the smoke test has started those exact images and got a 200 out of
them, and the tag it tested is the tag the deploy pins - which is also the tag named in the run summary,
so the sha to pin during an incident is readable without an ssh session.

The last hop is what used to be typed by hand:

```sh
cd ~/localhost0808
git pull --ff-only          # for compose and the migration scripts
docker compose pull
docker compose up -d --wait
```

`--ff-only`, so a dirty or diverged checkout on the box stops the deploy instead of being merged over; the
untracked `.env` beside it is unaffected. `docker compose pull` is not optional - `IMAGE_TAG` defaults to
the moving `production` tag, and `up -d` alone will happily keep running the image already on disk.
`--wait` blocks until every healthcheck passes and exits non-zero if one does not, so an unhealthy stack is
a red run rather than a green one over a dead site.

`deploy-to-vps.yml` also has a `workflow_dispatch` trigger, with an optional `tag` input, for a redeploy or
a rollback without a merge.

### What the runner needs

Four repo secrets, and a key that exists only as one of them:

```sh
# on the vps, as the deploy user
ssh-keygen -t ed25519 -C "github-actions-deploy" -f ~/.ssh/gha_deploy -N ""
cat ~/.ssh/gha_deploy.pub >> ~/.ssh/authorized_keys
cat ~/.ssh/gha_deploy            # the private half goes into VPS_SSH_KEY, then delete this file

# from a machine that already trusts the box
ssh-keyscan <host>               # goes into VPS_KNOWN_HOSTS
```

| secret | what |
| --- | --- |
| `VPS_HOST` | the address the runner dials |
| `VPS_USER` | the deploy user |
| `VPS_SSH_KEY` | the private half of the dedicated key above, and nothing that is also on a laptop |
| `VPS_KNOWN_HOSTS` | the `ssh-keyscan` line, so the job cannot be steered at whatever else answers on that address |

The host key is pinned rather than accepted blindly, and the deploy job runs with `permissions: {}` -
secrets in, nothing out. The honest cost is still that a GitHub secret is a shell on the server, so
restrict it there too: a `command="..."` prefix in `authorized_keys`, or a user that can do nothing else,
so a leaked secret runs one script instead of granting a login.

## Migrations

They run when the backend container starts. `backend/docker-entrypoint.sh` is the image's `CMD`:

```sh
alembic upgrade head
exec uvicorn app.main:app --host 0.0.0.0 --port 8000
```

`set -e` means a failed migration kills the container instead of serving against a schema it does not
match, and `restart: unless-stopped` turns that into a restart loop rather than a wrong answer. A schema
change therefore ships with the code that needs it, and the "only when the pull brought a migration"
judgement call - the step most likely to be skipped at the wrong moment - is gone.

`smoke.yml` is what keeps a migration that cannot apply from reaching the box: it brings the published
images up against an empty postgres, so the entrypoint runs there first. What it cannot catch is the
data-dependent kind - a `NOT NULL` on a populated table, a unique index the existing rows violate. That
wants a Neon branch cut from `production` instead of an empty database, which is a secret and two steps in
`smoke.yml`, and becomes worth it the moment there is data worth colliding with.

It is `CMD` and not `ENTRYPOINT`, so an explicit command replaces the script whole rather than migrating on
its way to something else:

```sh
docker compose run --rm backend alembic current
docker compose run --rm backend alembic downgrade -1
```

## Checking it worked

```sh
curl localhost:8080/api/health        # the app is up
curl localhost:8080/api/health/db     # neon is reachable; 503 if not
```

Then load the site through the real hostname and log in, which is the only thing that exercises the whole
chain end to end.

## Rolling back

Every push to `production` leaves a `sha-<short>` tag behind, so rollback is an env edit and a restart:

```sh
vim .env                # IMAGE_TAG=sha-abc1234
docker compose up -d --wait
```

Seconds, not a build, and the pin holds until you put `production` back. The tags are in the workflow's
run summary, or under the repo's Packages. The next merge to `production` deploys over it, though - the
deploy passes its own tag and does not read that line - so a pin is for an incident, not for parking.

**Rolling back past a migration does not work, and fails loudly.** The older image's alembic scripts do not
contain the revision now recorded in the database, so its `alembic upgrade head` refuses to run from a
revision it cannot find, the container dies, `restart: unless-stopped` loops it, and
`depends_on: service_healthy` keeps the frontend down with it. So: `alembic downgrade` first, or fix
forward. That is worse than the old silent mismatch in one way and better in another - it fails loudly
instead of serving wrong answers - and it is the price of migrating on start.

## The visitor IP on the index page

`GET /api/visitor` shows the caller's IP, and `backend/app/services/visitor.py` reads it from
`CF-Connecting-IP`. Cloudflare's edge sets that header on every request and **overwrites whatever the client
sent**, so it cannot be forged from the internet and it needs no counting or guessing about how many proxies
are in the chain.

`BEHIND_CLOUDFLARE` gates it, because a backend reached without Cloudflare in front would believe a header
anyone can send. It defaults to `false`, which reads the socket peer - the safe answer, not the useful one.
On the vps it is `true`; in dev it stays `false`, where the peer is your own machine anyway.

This replaced a `TRUSTED_PROXY_HOPS` count over `X-Forwarded-For`, which the first real deploy proved could
not work at any value: cloudflared does not pass the edge's `X-Forwarded-For` through the tunnel, so by the
time caddy has appended its own peer the header holds one container address and nothing else. Verified
since against `https://localhost0808.com/cdn-cgi/trace`, which is Cloudflare's own view of the same
connection. A docker address on the page now means `BEHIND_CLOUDFLARE` is not `true`.

The cost is that this endpoint is now only correct behind Cloudflare - see
[ADR-0005](adr/0005-the-visitor-ip-comes-from-cloudflare.md).

## Todo and debt

Everything that has to happen before this is a real deployment, roughly in order.

**Blocking a first deploy**

- The VPS does not exist. Buy it, harden it: non-root user, key-only ssh, unattended upgrades.
- The domain is bought at porkbun but its nameservers are not yet delegated to Cloudflare, which
  token-mode tunnels need.
- The tunnel exists in Zero Trust but has no route and no connector. Add a published application pointing
  at `http://frontend:80`, and put its token in `.env`.
- The vps is not logged in to ghcr, and the `read:packages` PAT it needs does not exist yet.
- The deploy key does not exist and the four repo secrets are unset, so `deploy-to-vps.yml` cannot run.
  See **What the runner needs** above.
- The first account has to be created out of band, and as an admin. `/api/users/register` is behind
  an admin's token, so a fresh database has nobody who can sign in to use it; `backend/docs/auth.md`
  carries the one-off command that seeds it.
- Neon's `production` branch is empty and nothing points at it. Decide whether the deployment uses it or
  keeps sharing `main`, then run the migrations against whichever it is.
- Confirm the stack survives a reboot. `restart: unless-stopped` should cover it once docker itself is
  enabled at boot; verify rather than assume.

**Known weak spots**

- A merge to `production` reaches the live site with no person in the loop. `smoke.yml` gates it, but only
  on whether the images start and answer - see
  [ADR-0004](adr/0004-images-built-in-ci-and-pulled-by-the-vps.md). Nothing checks behaviour, and there is
  no automatic rollback: a deploy that fails leaves the previous containers running and a red run to read.
- A GitHub Actions secret is a shell on the vps. The key is dedicated and the host key is pinned, but it is
  still a login until it is restricted server-side to the deploy script.
- A private repo gets 500 MB of ghcr storage and 1 GB/month of pull bandwidth on the free plan. Layer reuse
  keeps both small and `build-and-publish.yml` prunes untagged versions, but nothing watches the quota.
- The ghcr PAT expires. Nothing warns you; the symptom is a `docker compose pull` that suddenly 401s.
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
- No automated tests. `checks.yml` gates a publish on lint, typecheck, a build, an import of the app and a
  single-migration-head check; `smoke.yml` gates a deploy on the images starting, migrating and answering
  four urls. Between them that catches a broken build and a broken startup, and nothing at all about
  behaviour. Testing is still by hand.
- Backups are whatever Neon's plan provides. Confirm the retention window, and that a restore has actually
  been tried.
