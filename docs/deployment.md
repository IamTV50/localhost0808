# Deployment

The site is live at `https://localhost0808.com`: a single VPS behind a Cloudflare Tunnel, images built in
GitHub Actions, Postgres on Neon, shared files on Cloudflare R2. A merge to `production` builds, smoke-tests and ships with no person in the
loop. Changing the environment is the one deliberate exception, and it takes an ssh session.

This file covers how the deployment is built and why, and every command that set the box up. A new
deployment starts at [From zero](#from-zero). The box's
address and its deploy user are not in this repo. They live in the `VPS_HOST` and `VPS_USER` repo secrets.
Where a command below needs them, it says `<deploy-user>@<vps-ip>`, and `<github-user>` is the account that owns
the repo.

## Contents

- [What gets deployed](#what-gets-deployed)
- [Where it runs](#where-it-runs)
- [How traffic arrives](#how-traffic-arrives)
- [Why there is one origin and no CORS](#why-there-is-one-origin-and-no-cors)
- [CI and the deploy pipeline](#ci-and-the-deploy-pipeline)
  - [What the runner needs](#what-the-runner-needs)
- [Environment](#environment)
  - [Changing an env value](#changing-an-env-value)
  - [The three env files](#the-three-env-files)
- [Migrations](#migrations)
- [Checking it worked](#checking-it-worked)
- [Rolling back](#rolling-back)
- [Day-to-day on the box](#day-to-day-on-the-box)
- [Rebuilding the box](#rebuilding-the-box)
- [From zero](#from-zero)
- [Initial VPS setup](#initial-vps-setup)
  - [The login rate limit rule](#the-login-rate-limit-rule)
  - [Another machine](#another-machine)
- [The visitor IP on the index page](#the-visitor-ip-on-the-index-page)
- [Open items and debt](#open-items-and-debt)

## What gets deployed

Three containers from one `docker-compose.yml` at the repo root. Nothing is built on the server. See
[ADR-0004](adr/0004-images-built-in-ci-and-pulled-by-the-vps.md).

| service | image | what it is |
| --- | --- | --- |
| `backend` | `ghcr.io/iamtv50/localhost0808-backend` | uvicorn running `app.main:app` on :8000, published nowhere |
| `frontend` | `ghcr.io/iamtv50/localhost0808-frontend` | caddy serving the built SPA, and proxying `/api` and `/f` to `backend:8000` |
| `cloudflared` | `cloudflare/cloudflared`, pinned to a release | the tunnel to Cloudflare's edge; no inbound ports |

Both built images are tagged `production`, which moves with the branch, and `sha-<short>`, which does not.
`IMAGE_TAG` chooses between them and defaults to `production`.

The database is not one of them. Postgres lives on Neon and is reached over the network, so there is no
volume, no backup job, and nothing on the box holding state. The box talks to Neon's `production` branch;
development uses `main`.

Files shared by a link are not on the box either. They sit encrypted in a private Cloudflare R2 bucket, one
for production and one for development, and every byte passes through the backend in both directions. R2 is
optional: without its keys the stack runs with file sharing off. How it works is in
[backend/docs/shares.md](../backend/docs/shares.md).

## Where it runs

A netcup VPS nano G11s: 2 GB RAM, 2 vCPU, Debian 13 (trixie) minimal. On it are Docker with the compose
plugin, a checkout of this repo on the `production` branch, and a `.env` beside it.

The box was hardened before anything ran on it:

- **ssh is key-only.** Root login, password auth and keyboard-interactive auth are switched off in a drop-in,
  `/etc/ssh/sshd_config.d/99-hardening.conf`, which wins over the stock config because sshd takes the first
  value it sees. You log in as a non-root user in the `sudo` and `docker` groups. The root password still
  exists, but only for netcup's serial/VNC console, which is the way back in after an ssh lockout.
- **ufw denies all incoming traffic except ssh.** Docker's own iptables rules bypass ufw, but that does not
  matter here. The only published port is bound to `127.0.0.1`.
- **unattended-upgrades** handles security updates.
- **2 GB of swap**, persisted in `/etc/fstab`, with `vm.swappiness=10`. Nothing depends on it now that images
  build in CI.
- **Docker comes from Docker's own apt repo**, for the compose plugin, and is enabled at boot. All three
  services are `restart: unless-stopped`. The box has come back from a host outage at netcup on its own,
  with nothing started by hand.

The box keeps its IPv4 address, though an IPv6-only box would have cost slightly less. Neither `github.com`
nor `ghcr.io` publishes an AAAA record, so an IPv6-only server cannot clone the repo or pull an image without
a proxy.

Steady state is about 450 MB of the 2 GB: uvicorn about 120 MB, caddy 15, cloudflared 30, dockerd 120 and the
OS 150. The shipped images are about 50 MB for the frontend and 330 MB for the backend.

## How traffic arrives

```
browser
  -> cloudflare edge          tls, dns, sets CF-Connecting-IP
  -> cloudflared              outbound tunnel, no inbound port on the vps; does not pass X-Forwarded-For on
  -> caddy      :80           static files, or /api/* and /f/* onward
  -> uvicorn    :8000         fastapi
  -> neon                     postgres, over tls
  -> r2                       shared files, over tls
```

There is nothing to firewall beyond ssh. cloudflared dials out to Cloudflare and the tunnel runs over that
connection, so no port is open to the internet. The only published port in compose is `127.0.0.1:8080:80`.
It is bound to loopback and exists for local testing and for `ssh -L 8080:127.0.0.1:8080 <deploy-user>@<vps-ip>`
when something needs looking at on the server. The backend publishes nothing at all and is reachable only
through caddy.

The domain was bought at Porkbun. Its nameservers are delegated to a Cloudflare zone on the Free plan, which
a token-mode tunnel needs. The `MX` and `v=spf1` records stay, for Porkbun's email forwarding. Cloudflare's
CNAME flattening lets them sit beside the tunnel's apex CNAME. The steps for the zone and the tunnel are in
[From zero](#from-zero).

The tunnel is in token mode, so its ingress config lives in the Zero Trust dashboard and no tunnel config file
lives in this repo. Its one published application sends the apex, `localhost0808.com`, to `frontend:80` over
`HTTP`.

`frontend:80` is the compose service name, resolved by docker's DNS from inside the cloudflared container.
It is not the VPS's address. That would send the request out of the box and back at a port bound to
loopback, which defeats the point of the tunnel.

`HTTP` there still serves an https site. TLS ends at Cloudflare's edge, which holds a free Universal SSL
certificate. The edge reaches cloudflared through the tunnel, which is always encrypted. The last hop, from
cloudflared to caddy, is plain HTTP on the docker bridge and never leaves the machine. A certificate for the
name `frontend` is not something any CA issues, hence `auto_https off` in the Caddyfile. The zone's SSL mode
is **Full**, never Flexible, and **Always Use HTTPS** is on.

The zone also has one rate limiting rule, on `/api/auth/login`: 5 attempts per 10 seconds from one address,
then a 10-second block. A blocked request gets a `429` with Cloudflare's own HTML page and never reaches the
box. Its exact settings, and how to create and check it, are in
[The login rate limit rule](#the-login-rate-limit-rule). The longer limits are in the app, in
`backend/docs/auth.md`.

Two more zone settings exist for the public file links under `/f/`, which are fetched by servers and not only
by browsers. A cache rule keeps the edge from storing them, and Bot Fight Mode is off, because a server cannot
solve its challenge. Both are in step 6 of [From zero](#from-zero).

## Why there is one origin and no CORS

The SPA calls the API at a relative `/api` path, and the backend has no CORS middleware. Caddy makes that
work in production, the same way the vite proxy does in dev. This is the load-bearing decision of the whole
setup, and the reasoning is in [ADR-0003](adr/0003-one-origin-behind-caddy.md). In short: there is one
hostname, no CORS config, and no API URL anywhere in the browser bundle, so the same frontend image is
correct on any host.

## CI and the deploy pipeline

Four workflows in `.github/workflows/`, and a dependabot config beside them:

| file | when | what it does |
| --- | --- | --- |
| `checks.yml` | every PR, every push to `main`, and called before a publish | on a PR, each half's tests first (`pnpm test`, `uv run pytest`) and a check that the committed spec and generated types are current; then, everywhere, lint, typecheck and build the frontend, and `uv sync --frozen` plus a single-alembic-head check for the backend |
| `build-and-publish.yml` | push to `production`, or by hand | runs `checks.yml` in full, builds both images, pushes them to ghcr as `production` and `sha-<short>`, prunes untagged versions |
| `deploy-to-vps.yml` | a successful `build-and-publish` on `production`, or by hand | calls `smoke.yml` on the exact `sha-` tag, then ssh's to the box, deploys it and prunes the images it replaced |
| `smoke.yml` | called by the deploy | starts that tag against a throwaway postgres and asks it for `/api/health`, `/api/health/db`, `/`, `/notes` and a file link that does not exist |
| `dependabot.yml` | monthly | one grouped PR for frontend dependencies; tailwind and typescript majors held back for a manual upgrade |

On PRs and `main`, `checks.yml` runs only the half a change touches. It gates with a job-level `if:` rather
than `paths:`, because a skipped job counts as passing and a skipped workflow would leave a required check
waiting. Before a publish it always runs both halves. The test jobs run on pull requests only: a commit on
`main` or `production` already passed them on its PR. Each half's build job `needs` its test job, so a red
suite skips the build rather than spending a runner on it, while a skipped suite does not. A failed
Playwright run uploads its report as an artifact. A change to `backend/openapi.json` alone counts as a
frontend change too, because the frontend's types and mocks are generated from it.

**Merging to `production` is the whole deploy procedure.** The VPS is not told to pull until the smoke test
has started those exact images and got the expected answer from each URL. The tag it tested is the tag the deploy pins,
and that tag is also named in the run summary, so the sha to pin during an incident is readable without an
ssh session. The last hop runs this on the box:

```sh
cd ~/localhost0808
git pull --ff-only          # for compose and the migration scripts
docker compose pull
docker compose up -d --wait --wait-timeout 300
docker compose ps
docker image prune -af
```

with `IMAGE_TAG=sha-<short>` set in that shell, which compose prefers over `.env`.

- **`--ff-only`**: a dirty or diverged checkout on the box stops the deploy instead of being merged over. The
  untracked `.env` is unaffected. If you have edited a tracked file on the box, the deploy goes red here and
  the site keeps running the old image. Fix it with `git status`, then `git checkout -- <file>`.
- **`docker compose pull`** is not optional. `up -d` alone will happily keep running whatever image is
  already on disk.
- **`--wait`** blocks until every healthcheck passes and exits non-zero if one does not, so an unhealthy
  stack is a red run rather than a green one over a dead site.
- **`docker image prune -af`** removes every image no container uses. That means the previous deploy's
  `sha-` tags (about 400 MB a deploy), a stale local `production`, and an old cloudflared. Tagged images are
  not dangling, so a plain `prune -f` would keep all of them. It runs only after `--wait` passed, so the
  images in use are always kept, and a failed prune is logged without turning a good deploy red.

`deploy-to-vps.yml` also has a `workflow_dispatch` trigger with an optional `tag` input, for a redeploy or a
rollback without a merge: *Actions -> deploy-to-vps -> Run workflow*. It smoke-tests that tag first, the
same as an automatic run.

### What the runner needs

Four repo secrets, all set:

| secret | what |
| --- | --- |
| `VPS_HOST` | the address the runner dials |
| `VPS_USER` | the deploy user |
| `VPS_SSH_KEY` | the private half of a key used only by the deploy, and nothing that is also on your machine |
| `VPS_KNOWN_HOSTS` | the box's host keys, so the job cannot be steered at whatever else answers on that address |

The key was generated on the box, its public half was appended to `authorized_keys`, and the private file was
deleted once it was in the secret:

```sh
# on the vps, as the deploy user
ssh-keygen -t ed25519 -C "github-actions-deploy" -f ~/.ssh/gha_deploy -N ""
cat ~/.ssh/gha_deploy.pub >> ~/.ssh/authorized_keys
cat ~/.ssh/gha_deploy            # into VPS_SSH_KEY, then rm ~/.ssh/gha_deploy

ssh-keyscan <vps-ip> 2>/dev/null    # into VPS_KNOWN_HOSTS
```

Run `ssh-keyscan` on the box itself, not from your machine. Nothing else can answer that way, and Git Bash's
`ssh-keyscan` is too old to negotiate with an OpenSSH 10 server. It fails with
`choose_kex: unsupported KEX method` and prints no keys. Compare
`ssh-keyscan <vps-ip> 2>/dev/null | ssh-keygen -lf -` against
`for f in /etc/ssh/ssh_host_*_key.pub; do ssh-keygen -lf "$f"; done` before pasting.

The host key is pinned rather than accepted blindly, and the deploy job runs with `permissions: {}`: secrets
in, nothing out. The cost is still that a GitHub secret is a shell on the server. See the open items.

## Environment

One file, `.env` at the repo root on the server, copied from `.env.template` and filled in by hand. Compose
reads it for the backend container and for `TUNNEL_TOKEN`. It is gitignored and never baked into an image,
and `.dockerignore` in both packages keeps stray `.env` files out of the build context. It is `chmod 600`,
and the secrets in it are plaintext, which is the accepted state for now.

**The pipeline never touches `.env`.** That is a deliberate choice, not a gap. The runtime secrets never pass
through GitHub, and the deploy key can change which image runs but not what it is configured with. Env
changes are rare, so the price is an ssh session when one happens.

### Changing an env value

```sh
ssh <deploy-user>@<vps-ip>
cd ~/localhost0808
nano .env
docker compose pull
docker compose up -d --force-recreate
```

**Run `docker compose pull` first. Skipping it is the mistake that bites.** `deploy-to-vps.yml` runs with
`IMAGE_TAG=sha-<short>` in its shell, which compose prefers over `.env`, so the deploy pulls and runs that
immutable tag. Your own ssh session has no such variable and reads `IMAGE_TAG=production` from `.env`
instead. That is a different tag, and the deploy had no reason to fetch its local image. Without the pull, a
manual `up -d` quietly rolls the stack back to whatever `production` was last pulled, and a code change
appears not to have deployed when it did. This happened on the box when `BEHIND_CLOUDFLARE` was switched on.

Use `--force-recreate`, not a bare `up -d`, which recreates only what it decides has changed. An env value
whose whole job is to switch behaviour on should not depend on that decision, because the failure is silent
and looks exactly like the change not working. Unscoped, the command also restarts cloudflared, and the
tunnel drops for a second or two. Name the service, as in `--force-recreate backend`, when that matters.

**A new key travels separately from the code that reads it.** The deploy ships the image, never the `.env`
line, so a merge that introduces a setting lands with that setting at its default. If the default is "off",
the feature ships switched off. If the setting has no default, the new backend cannot start: the deploy has
already swapped the containers, so the site goes down and `--wait` turns the run red. So:

1. add the key to `.env` on the box first; the running image ignores keys it does not know
2. add it to `.env.template`, and to the `environment` step of `smoke.yml` if the backend cannot start
   without it, in the PR that needs it
3. merge

This only works for *runtime* variables, which is everything here. It would not work for a `VITE_*`
variable, because those are inlined into the JS bundle at build time and would need an image rebuild. That
is one of the reasons the frontend has no environment of its own in production.

### The three env files

There are three, and the key names overlap, which makes it look like duplication. It is not: they belong to
different machines and never coexist. A dev machine has the bottom two; the server has only the top one.

| file | read by | when |
| --- | --- | --- |
| `.env` (root) | compose - the backend container, and `TUNNEL_TOKEN` | `docker compose up` |
| `backend/.env` | pydantic-settings, through `env_file` in `app/config.py` | `uv run python -m app` |
| `frontend/.env` | `loadEnv` in `vite.config.ts` | `pnpm dev` |

Where the names do overlap, the values cannot match anyway. `BEHIND_CLOUDFLARE` is `false` on a dev machine
and `true` on the VPS, and `DATABASE_URL` names whichever Neon branch that environment talks to. `APP_ENV`
picks how much of R2's free tier the environment may fill. The `R2_*` keys and `SHARE_MASTER_KEY` are different
in each file too: the dev bucket, its own token and its own master key on a dev machine, and production's on
the VPS alone.

Two keys are deliberately one-sided. `DATABASE_URL_FOR_CLAUDE` is in `backend/.env` and absent from the root
template. It is an agent-only Neon branch the app never reads and has no business on a server, which is also
why compose does not simply point `env_file` at `backend/.env` and save a file. `TUNNEL_TOKEN` is in the root
file only, because it configures the cloudflared container rather than the app.

`frontend/.env` never reaches the server in any form. The frontend image takes no build arguments, and its
container holds no environment at all. `VITE_DEV_API_TARGET` configures the dev server and nothing else.

## Migrations

They run when the backend container starts. `backend/docker-entrypoint.sh` is the image's `CMD`:

```sh
alembic upgrade head
exec uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Because of `set -e`, a failed migration kills the container instead of letting it serve against a schema it
does not match, and `restart: unless-stopped` turns that into a restart loop rather than a wrong answer. A
schema change therefore ships with the code that needs it, and nobody has to judge whether a pull brought a
migration. That judgement was the step most likely to be skipped at the wrong moment.

`smoke.yml` keeps a migration that cannot apply from reaching the box. It brings the published images up
against an empty postgres, so the entrypoint runs there first. It cannot catch the data-dependent kind: a
`NOT NULL` on a populated table, or a unique index the existing rows violate. Catching that needs a Neon
branch cut from production instead of an empty database. That is one secret and two steps in `smoke.yml`,
and it becomes worth it once there is data worth colliding with.

The script is `CMD` and not `ENTRYPOINT`, so an explicit command replaces it whole rather than migrating on
its way to something else:

```sh
docker compose run --rm backend alembic current
docker compose run --rm backend alembic downgrade -1
```

## Checking it worked

On the box:

```sh
docker compose ps                     # all three up, backend and frontend healthy
curl localhost:8080/api/health        # the app is up
curl localhost:8080/api/health/db     # neon is reachable; 503 if not
```

With the R2 keys set, the backend's log has no `file sharing is off` line. That line names the missing keys
when there are any.

Then load `https://localhost0808.com` and log in. Logging in is the only check that exercises the whole
chain end to end. A deep link like `/notes` should reload without a 404, which proves caddy's `try_files`
fallback.

For file sharing, upload a picture with **public link** on and fetch the link from your own machine, twice:

```sh
curl -sI https://localhost0808.com/f/<public-id>.png    # 200, image/png, cache-control: no-store
```

`cf-cache-status` must never say `HIT`. Delete the link on the file share page and the same command answers 404.
An HTML page with a challenge instead of the file means Bot Fight Mode is still on.

## Rolling back

Every push to `production` leaves a `sha-<short>` tag behind. The easiest rollback is
*Actions -> deploy-to-vps -> Run workflow* with that tag, which smoke-tests it and deploys it. On the box,
rolling back is an env edit and a restart:

```sh
nano .env                # IMAGE_TAG=sha-abc1234
docker compose up -d --wait
```

The older tag is no longer on disk, because every deploy prunes the images it stopped using. `up -d` pulls a
missing image by itself, and the workflow rollback pulls anyway. It is a pull and a restart, with no build,
and the pin holds until you put `production` back. The tags are in the workflow's run summary, or under the
repo's Packages. The next merge to `production` deploys over the pin, though, because the deploy passes its
own tag and does not read that line. So a pin is for an incident, not for parking.

**Rolling back past a migration does not work, and fails loudly.** The older image's alembic scripts do not
contain the revision now recorded in the database. Its `alembic upgrade head` refuses to run from a revision
it cannot find, so the container dies and `restart: unless-stopped` loops it. Meanwhile
`depends_on: service_healthy` keeps the frontend down with it, and `docker compose logs backend` says
`Can't locate revision identified by ...`. Downgrade first, or fix forward, which is usually shorter:

```sh
docker compose run --rm backend alembic downgrade -1    # with the newer image still pinned
nano .env                                               # then pin the older tag
docker compose up -d --wait
```

## Day-to-day on the box

```sh
docker compose logs -f backend
docker compose logs --tail 100 cloudflared
docker image prune -af                # every image no container uses; each deploy already does this
```

Logs are json-file, capped at 10 MB x 3 per service, so they cannot fill the disk. The box authenticates to
ghcr through `docker login`, which is stored in `~/.docker/config.json`, using a classic PAT scoped to
`read:packages` only, with no expiry. Classic rather than fine-grained, because ghcr's fine-grained support
fails as a confusing 403.

## Rebuilding the box

Moving to another provider, upgrading to a bigger box, or recovering from a factory reset all mean
rebuilding the server. Almost nothing about it is specific to the server. The domain, the Cloudflare zone
and its rules, the tunnel and its route, the registry, the images, the database, the R2 buckets and the ghcr
PAT all live elsewhere and come back unchanged. They are steps 1 to 6 of [From zero](#from-zero), and a rebuild
skips them.

`SHARE_MASTER_KEY` is the one value to carry over from the old `.env`. With a new one the api starts, but every
file uploaded before it is unreadable, and those links are dead until they expire. R2 shows a token's secret only
once, so copy `R2_SECRET_ACCESS_KEY` too, or make a new token. The tunnel's route names `frontend:80` on a docker network, not a machine. Paste the same
`TUNNEL_TOKEN` into the new box's `.env`, and the old connector drops off as the new one registers. Nothing
in DNS changes, so there is no propagation to wait for.

What has to be redone is the [initial VPS setup](#initial-vps-setup), from the top. Two of its steps change
something on GitHub: step 7 adds a deploy key to the repo, and step 10 replaces the runner's secrets. Remove
the old box's key from GitHub once the new one pulls.

## From zero

One path, in order, from "the accounts exist" to "the site answers". The accounts are Neon, GitHub, Porkbun,
Cloudflare and netcup, and making them is not covered. Where another section already has the steps, this one
links it. Steps 1 to 6 are one-time and live off the box. A rebuild starts at step 7.

**1. Neon.**

1. Create a project on **Postgres 18**, in an EU region near the VPS. The templates' example host is AWS
   `eu-central-1`.
2. The project starts with one root branch. Name it `production` if it is not already.
3. Under **Branches -> New branch**, make two children of `production`: `main` and `claudes-playground`.
4. For each branch, copy the connection string from **Connect** with connection pooling on. The host has
   `-pooler` in it. Paste it verbatim, `?sslmode=require` included.

| branch | where its string goes |
| --- | --- |
| `production` | `DATABASE_URL` in the root `.env`, on the VPS and nowhere else |
| `main` | `DATABASE_URL` in `backend/.env`, on a dev machine |
| `claudes-playground` | `DATABASE_URL_FOR_CLAUDE` in `backend/.env`, for agents |

The pooled string is the one the backend is built for. `backend/app/lib/db/session.py` turns off psycopg's
prepared statements, because the pooler is PgBouncer in transaction mode and cannot carry them.

All three branches start empty. `production` migrates when the backend container first starts in step 7,
`main` migrates with `uv run alembic upgrade head` from the README's setup, and `claudes-playground` takes
`production`'s schema whenever it is reset to its parent.

**2. GitHub.** `main` is where pull requests land, and `production` is where a merge deploys.

1. Create `production` from `main`: `git push origin main:production`. That runs `build-and-publish.yml`,
   which pushes both images to ghcr and creates the two packages, `localhost0808-backend` and
   `localhost0808-frontend`. `deploy-to-vps.yml` runs after it and goes red, because there is no box and no
   secret yet. Nothing needs cleaning up.
2. The packages are created private, like the repo, and linked to it. They are listed under the repo's
   *Packages*. Leave them private. The box logs in to pull.
3. Make the PAT the box pulls with: *Settings -> Developer settings -> Personal access tokens -> Tokens
   (classic)*, scope `read:packages` only, no expiry. It goes into step 7 of the VPS setup. Why it is classic
   is in [Day-to-day on the box](#day-to-day-on-the-box).
4. The four secrets in [What the runner needs](#what-the-runner-needs) come from the box, so they are set in
   step 10 of the VPS setup, not here.

**3. Domain and Cloudflare zone.** Why it is set up this way is in [How traffic arrives](#how-traffic-arrives).

1. In Cloudflare, add `localhost0808.com` as a domain, on the **Free** plan. It scans and imports the records
   Porkbun already serves.
2. Delete Porkbun's parking records from the import. Keep the `MX` records and the `TXT` record that starts
   `v=spf1`.
3. At Porkbun, replace the domain's *Authoritative Nameservers* with the two Cloudflare gives. The zone stays
   pending until Cloudflare sees them.
4. **SSL/TLS -> Overview**: **Full**, never Flexible. **SSL/TLS -> Edge Certificates**: **Always Use HTTPS**
   on.

**4. Tunnel.**

1. In Zero Trust, **Networks -> Tunnels -> Create a tunnel**, type **Cloudflared**, and name it.
2. The install screen shows a command with `--token eyJ...`. Do not run it. The token is a secret, it goes
   into `TUNNEL_TOKEN` at step 9 of the VPS setup, and the tunnel's page shows it again later.
3. Add the one published application. Older dashboards call it a public hostname.

| field | value |
| --- | --- |
| hostname | `localhost0808.com`, the apex |
| type | `HTTP` |
| URL | `frontend:80` |

Saving it creates the apex CNAME to the tunnel, so no DNS record is added by hand. The tunnel shows as down
until step 9 of the VPS setup.

**5. The login rate limit rule.** [The login rate limit rule](#the-login-rate-limit-rule), on the same zone.
Its check needs the site up, so run that part after step 7.

**6. R2, for file sharing.** Optional. Skip it and the site runs with file sharing off, and can be given the
keys later. Do it once for production and once for development, in the same Cloudflare account.

1. Add the subscription: **Build -> Storage & databases -> R2 object storage -> Overview**. It asks for a
   payment method. The free tier is 10 GB of storage a month for the whole account, and **use past it is billed,
   not refused**. The app's own cap is what keeps it free: 9 GB in production and 500 MB in development, in
   `backend/app/services/shares/limits.py`.
2. Create two buckets, one for production and one for development. A jurisdiction (EU) guarantees where the
   files are stored, and a location hint only asks. Either works, but a jurisdiction cannot be changed later,
   and it gives the bucket an endpoint of its own, see the table below. Leave both private, with no `r2.dev`
   URL and no custom domain.
3. In each bucket, under **Settings -> Object Lifecycle Rules -> Add rule**, delete objects 4 days after they
   were uploaded. Then bring the default rule, which aborts incomplete multipart uploads after 7 days, down to
   1 day. The app deletes its own files long before that. These rules catch what it could not, and they keep
   running when it does not. The app's token cannot manage them, so they exist only in the dashboard.
4. Back on **R2 object storage -> Overview**, under **Account Details**, open **Manage** next to **API Tokens**
   and choose **Create Account API token**. Make one per bucket, with the permission **Object Read & Write**
   and scoped to that bucket alone. The secret is shown once.
5. Make a master key per environment with `openssl rand -base64 32`. Never use one on both.

| key | value | production | development |
| --- | --- | --- | --- |
| `R2_ENDPOINT_URL` | the S3 api url: `https://<account id>.r2.cloudflarestorage.com`, or `https://<account id>.eu.r2.cloudflarestorage.com` for a bucket with the EU jurisdiction. The wrong one answers `AccessDenied` | root `.env` on the VPS | `backend/.env` |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | that bucket's token | same | same |
| `R2_BUCKET` | that bucket's name | same | same |
| `SHARE_MASTER_KEY` | that environment's own | same | same |
| `APP_ENV` | which storage cap applies | `production` | `development` |

Production's values go nowhere but the VPS. Two zone settings finish it:

1. On the zone's **Cache Rules** page, **Create rule**, name it `file links`, and use this as the custom filter
   expression. Under **Cache eligibility** pick **Bypass cache**, then **Deploy**.

   ```
   starts_with(http.request.uri.path, "/f/") or (http.request.uri.path wildcard "/api/shares/*/content")
   ```

   Cloudflare caches by file extension, so without `no-store` from the app a deleted picture would live on at
   the edge. The rule is the second lock on the same door.
2. On the zone's **Security -> Settings** page, filter by **Bot traffic** and turn **Bot fight mode** off. It
   is off for the whole zone, because it
   [cannot be skipped for one path](https://developers.cloudflare.com/bots/get-started/bot-fight-mode/). The
   services that fetch a file link are servers, and it would hand them a challenge page instead of the file.

**7. The VPS.** [Initial VPS setup](#initial-vps-setup), from the top.

**8. Check it.** [Checking it worked](#checking-it-worked). The path is done when `https://localhost0808.com`
loads and a login goes through.

## Initial VPS setup

Every command run on the box, in order, from the first root login to the site answering through the tunnel.
It is step 7 of [From zero](#from-zero) and assumes steps 1 to 6 are done: the Neon branch, the images and
the PAT, the zone, the tunnel, the rate limit rule and, if files are to be shared, R2. Those are one-time, they live off the box, and a
rebuild does not touch them. Two steps differ from what the first setup ran, and say so.

**1. An ssh key, on your machine, first.** netcup authenticates the first root login with a password, so
there is no key to log in with until you make one. Check before assuming one exists. Skipping that check
caused the one lockout.

```sh
ls ~/.ssh/id_*.pub                    # nothing listed means nothing exists
ssh-keygen -t ed25519 -C "<deploy-user>@<machine>"
cat ~/.ssh/id_ed25519.pub             # the public half, for step 3
```

Use the default path, with a passphrase. The fingerprints in netcup's welcome email are the box's host keys,
for checking it on first connect. They are not your key.

**2. First login, as root.**

```sh
ssh root@<vps-ip>
passwd
apt update && apt upgrade -y
apt install -y sudo git ufw unattended-upgrades ca-certificates curl
```

The emailed password arrived in plaintext, so replace it with a generated one. ssh never uses it again, but
it is the way into netcup's serial/VNC console after a lockout, so keep it somewhere. Debian minimal ships
without `sudo`, `git`, `ufw` and `unattended-upgrades`, and `sudo` has to be in before root login goes.

**3. The deploy user, and your key.** Still as root, pasting the line from step 1:

```sh
adduser <deploy-user>                 # the name fields can be blank
usermod -aG sudo <deploy-user>
mkdir -p /home/<deploy-user>/.ssh
cat > /home/<deploy-user>/.ssh/authorized_keys <<'EOF'
ssh-ed25519 AAAA... <deploy-user>@<machine>
EOF
chown -R <deploy-user>:<deploy-user> /home/<deploy-user>/.ssh
chmod 700 /home/<deploy-user>/.ssh
chmod 600 /home/<deploy-user>/.ssh/authorized_keys
```

`.ssh` must be `700` and the file `600`, because sshd silently ignores a key file others can read.
`ssh-copy-id` does not work here, because it logs in with the password auth that step 4 turns off. Prove the
login in a second terminal before going on:

```sh
ssh <deploy-user>@<vps-ip>
whoami                                # <deploy-user>
sudo whoami                           # root
```

**4. Close off root and password login**, with the drop-in from [Where it runs](#where-it-runs). Back in the
root session:

```sh
cat > /etc/ssh/sshd_config.d/99-hardening.conf <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
EOF
sshd -t                               # syntax check
systemctl restart ssh
```

Keep the root session open until a third terminal has logged in as `<deploy-user>`. If that login fails, the
open session is the only way to fix it short of netcup's console.

**5. Firewall, updates, swap.** From here on, everything runs as `<deploy-user>` with `sudo`.

```sh
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw enable
sudo ufw status verbose

sudo dpkg-reconfigure -plow unattended-upgrades      # a dialog; answer yes

sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swap.conf
sudo sysctl -p /etc/sysctl.d/99-swap.conf
free -h                                              # a 2.0Gi swap row
```

`allow OpenSSH` comes *before* `enable`. The other way round, "deny incoming" applies to the session you are
typing into. Use `tee`, not `>>`: your own shell performs the redirect before `sudo` starts, so
`sudo echo ... >> /etc/fstab` fails with permission denied. The `/etc/fstab` line is what brings swap back
after a reboot.

**6. Docker**, from Docker's own repo for the compose plugin. The repo is `debian`, not `ubuntu`.

```sh
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | sudo tee /etc/apt/sources.list.d/docker.list
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker <deploy-user>
sudo systemctl enable --now docker
cat /etc/apt/sources.list.d/docker.list      # ...linux/debian trixie stable
```

Then log out of ssh entirely and reconnect. Group membership is read at login, and a new shell inside the
same session does not reread it.

```sh
docker compose version
docker run --rm hello-world           # works without sudo
systemctl is-enabled docker           # enabled, or nothing comes back after a reboot
```

**7. Clone, log in to ghcr, configure.** *Changed from the first setup:* that box cloned over https with a
classic `repo` token, and it pulls today with an ssh key on the GitHub account. A rebuilt box gets a
read-only deploy key on the repo instead. The key has no passphrase, because the deploy runs `git pull` with
nobody there to type one. It goes at the default path, so git's ssh finds it without a config file.

```sh
ssh-keygen -t ed25519 -C "localhost0808-vps" -N ""
cat ~/.ssh/id_ed25519.pub
```

Paste that line into the repo's *Settings -> Deploy keys -> Add deploy key*, with *Allow write access* off.
Then:

```sh
ssh -T git@github.com                 # "Hi <github-user>/localhost0808!" - the repo, not the account
git clone git@github.com:<github-user>/localhost0808.git
cd localhost0808
git checkout production
```

The first connection asks you to trust github.com's host key. Compare it against the fingerprints GitHub
publishes in its docs before answering yes.

```sh
read -s GHCR_PAT                      # paste, enter: not echoed, not in history
echo "$GHCR_PAT" | docker login ghcr.io -u <github-user> --password-stdin
unset GHCR_PAT
```

This uses the `read:packages` PAT from [Day-to-day on the box](#day-to-day-on-the-box). The login lands in
`~/.docker/config.json` and survives reboots.

```sh
cp .env.template .env && chmod 600 .env
openssl rand -hex 32                  # for JWT_SECRET_TOKEN; the box has no node
nano .env
```

`.env.template` explains each key. `DATABASE_URL` is Neon's `production` branch, `JWT_SECRET_TOKEN` is
rejected if it is under 32 characters, `BEHIND_CLOUDFLARE` is `true`, `APP_ENV` is `production`, and
`TUNNEL_TOKEN` stays empty until step 9. The four `R2_*` keys and `SHARE_MASTER_KEY` are from step 6 of
[From zero](#from-zero). Leaving any of them empty turns file sharing off and nothing else. A `SHARE_MASTER_KEY`
that is set but is not 32 bytes of base64 stops the backend from starting, and so does an `R2_ENDPOINT_URL`
that is not an https url.

A rebuild against the existing `production` branch already has its accounts. A fresh Neon branch has none, and
`POST /api/users/register` needs a signed-in admin. So once step 8 has the backend up, make the first account
with the script in [backend/docs/auth.md](../backend/docs/auth.md#registration-is-closed).

**8. Start it without the tunnel, and look.** *Changed from the first setup:* there is no `alembic upgrade`
step, because the backend migrates on start (see [Migrations](#migrations)).

```sh
docker compose pull backend frontend
docker compose up -d backend frontend
docker compose ps                     # both healthy within ~30s
```

A 401 on the pull means the `docker login` did not take, or the PAT lacks `read:packages`. cloudflared stays
out, because it crash-loops on an empty `TUNNEL_TOKEN`. Then, from your machine:

```sh
ssh -L 8080:127.0.0.1:8080 <deploy-user>@<vps-ip>
curl localhost:8080/api/health        # {"status":"ok"}
curl localhost:8080/api/health/db     # {"status":"ok"}, or 503 if DATABASE_URL is wrong
```

Leave that session open and load `http://localhost:8080` on your machine. That is the real stack: caddy, the
SPA, `/api` through to uvicorn, and uvicorn on Neon. The visitor IP on the index page means nothing here,
because no Cloudflare edge is in the path.

**9. Connect the tunnel.** The tunnel's install screen in the Zero Trust dashboard shows a command with
`--token eyJ...`. Copy the token only, and do not run the command: compose already runs cloudflared.

```sh
nano .env                             # TUNNEL_TOKEN=eyJ...
docker compose up -d
docker compose logs -f cloudflared    # "Registered tunnel connection", four times
```

**10. Let the runner in.** Make the runner's key and read the host keys on the box, then update the secrets
as in [What the runner needs](#what-the-runner-needs). `VPS_HOST`, `VPS_SSH_KEY` and `VPS_KNOWN_HOSTS` change
with the box, and `VPS_USER` changes only if `<deploy-user>` did. Then
*Actions -> deploy-to-vps -> Run workflow* proves that the runner gets in and that the checkout pulls with
nobody there.

**11. Check it.** Go through [Checking it worked](#checking-it-worked), then `sudo reboot`. When the box is
back:

```sh
ssh <deploy-user>@<vps-ip> 'cd localhost0808 && docker compose ps'    # all three up, started by nobody
```

### The login rate limit rule

Dashboard only, once per zone. Like the tunnel's route, it lives in Cloudflare and not on the box, so a
rebuild does not touch it, and this section is its only record in git. It is the only rate limiting rule the
Free plan allows, and login gets it because login is the one endpoint that needs no token and costs real
CPU: every attempt spends about 50ms in argon2.

1. In the Cloudflare dashboard, open the `localhost0808.com` zone, then **Security → Security rules →
   Create rule → Rate limiting rules**. Older dashboards have it under **Security → WAF → Rate limiting
   rules**.
2. Fill it in as below. On the expression, use **Edit expression** and paste it in whole.
3. **Deploy**.

| field | value |
| --- | --- |
| name | `login` |
| expression | `http.request.uri.path eq "/api/auth/login"` |
| counted by | IP |
| rate | 5 requests per 10 seconds |
| action | block, for 10 seconds |

The Free plan can match only on the path, count only by IP, and only over 10-second windows and timeouts.
Method is not available, so the rule counts any request to that path, but nothing except the login `POST`
goes there. The longer limits are in the app, in `backend/docs/auth.md`.

To check it, from your own machine, send seven wrong logins in a row:

```sh
for i in 1 2 3 4 5 6 7; do
	curl -s -o /dev/null -w '%{http_code} %{content_type}\n' -X POST https://localhost0808.com/api/auth/login \
		-H 'Content-Type: application/json' -d '{"username":"nobody","password":"wrong-password"}'
done
```

The same in one line, for Windows `cmd`:

```bat
for /L %i in (1,1,7) do @curl -s -o NUL -w "%{http_code} %{content_type}\n" -X POST "https://localhost0808.com/api/auth/login" -H "Content-Type: application/json" -d "{\"username\":\"nobody\",\"password\":\"wrong-password\"}"
```

Five `401 application/json`, then `429 text/html`. The HTML is the edge's block page, which is how you know
the rule answered and not the app. Run it again after ten seconds and the edge lets the request through. Now
the app answers instead, with `429 application/json`, because its own 5-a-minute window is still full. That
window empties within a minute.

### Another machine

To log in from a second machine as the same `<deploy-user>`, add a second line to `authorized_keys`. Do not
copy the first key.

1. On the new machine, make its own key: `ssh-keygen -t ed25519 -C "<deploy-user>@<machine>"`. Never copy a
   private key between machines.
2. Get the `.pub` line to a machine that already logs in. Run `ssh-keygen -lf` on it at both ends, and check
   that the fingerprints match before pasting.
3. From that machine, ssh in and append the line as a new line:

   ```sh
   echo 'ssh-ed25519 AAAA... <deploy-user>@<machine>' >> ~/.ssh/authorized_keys
   ```

   Append, never overwrite: `>>`, not `>`. The `github-actions-deploy` line has to stay, or the next deploy
   fails.
4. Keep that session open, and log in from the new machine in another terminal.

The `-C` comment is what makes each line identifiable. A lost machine is one deleted line, and the others keep
working. `ssh-copy-id` still does not apply, because it needs password auth.

## The visitor IP on the index page

`GET /api/visitor` shows the caller's IP, and `backend/app/services/visitor.py` reads it from
`CF-Connecting-IP`. Cloudflare's edge sets that header on every request and **overwrites whatever the client
sent**. It cannot be forged from the internet, and nothing has to count or guess how many proxies are in the
chain.

`BEHIND_CLOUDFLARE` gates it, because a backend reached without Cloudflare in front would believe a header
anyone can send. It defaults to `false`, which reads the socket peer: the safe answer, not the useful one.
On the VPS it is `true`; in dev it stays `false`, where the peer is your own machine anyway.

This replaced a `TRUSTED_PROXY_HOPS` count over `X-Forwarded-For`, which the first real deploy proved could
not work at any value. cloudflared does not pass the edge's `X-Forwarded-For` through the tunnel, so by the
time caddy has appended its own peer, the header holds one container address and nothing else. The fix has
since been verified against `https://localhost0808.com/cdn-cgi/trace`, which is Cloudflare's own view of the
same connection.

A docker address on the page now means `BEHIND_CLOUDFLARE` is not `true`. Testing with a plain
`curl localhost:8080/api/visitor` on the box proves nothing, because no edge is in that path. To check that
the code and the flag are live, fake the header the edge would set:

```sh
curl -s -H "CF-Connecting-IP: 9.9.9.9" localhost:8080/api/visitor    # {"ip":"9.9.9.9"}
```

The cost is that this endpoint is now only correct behind Cloudflare. See
[ADR-0005](adr/0005-the-visitor-ip-comes-from-cloudflare.md).

## Open items and debt

**Still to do**

- **File sharing needs its R2 setup and five keys on the box before it does anything in production.** Until
  then it ships switched off. The steps are step 6 of [From zero](#from-zero). Two things can only be proven on
  the real domain: a 500 MiB upload through Cloudflare, and an AI API fetching a public link.
- **The checkout on the box pulls with an ssh key on the GitHub account**, which can push to every repo
  the account can. A rebuilt box gets a read-only deploy key instead (step 7 of the
  [initial VPS setup](#initial-vps-setup)). To move this box over, delete its key from the account's
  *SSH and GPG keys*, add the same `.pub` under the repo's *Deploy keys* with write access off, and check
  that `ssh -T git@github.com` now names the repo. Once the repo is public, an https remote needs no
  credential at all. The ghcr packages have their own visibility setting, so the `read:packages` login stays
  until they are made public too.

**Known weak spots**

- A merge to `production` reaches the live site with no person in the loop. `smoke.yml` gates it, but only
  on whether the images start and answer. See [ADR-0004](adr/0004-images-built-in-ci-and-pulled-by-the-vps.md).
  Nothing checks behaviour, and there is no automatic rollback. A deploy that fails after `up` has
  already replaced the containers. A deploy that fails before `up` leaves the old ones running. Either way,
  what is left is a red run to read.
- A GitHub Actions secret is a shell on the VPS. The key is dedicated and the host key is pinned, but it is
  still a login until `authorized_keys` restricts it with a `command="..."` prefix, so a leaked secret could
  run one script and nothing more.
- A private repo gets 500 MB of ghcr storage and 1 GB/month of pull bandwidth on the free plan. Layer reuse
  keeps both small, and `build-and-publish.yml` prunes untagged versions, but nothing watches the quota.
- Neither the ghcr PAT nor the checkout's ssh key expires. Nothing breaks on a date, and a leaked copy of
  either keeps working until it is revoked on GitHub.
- Every image is pinned by tag: cloudflared in `docker-compose.yml`, and the bases of the two built ones
  (`node:22-alpine`, `caddy:2-alpine`, `python:3.12-slim-bookworm`, uv `0.9.26`). That is looser than a
  digest, and nothing bumps cloudflared on its own.
- Secrets are plaintext in `.env`, with no rotation story and no secret manager. Whoever holds that file can
  read every shared file, because the master key and the R2 token sit in it together.
- R2 bills what goes over its free tier instead of refusing it. The app's storage cap is the only guard, each
  environment counts only its own database, and nothing watches the bill.
- There is no log aggregation and no alerting. `docker compose logs` is the whole story.
- There is no uptime monitoring, though `/api/health/db` is a ready-made endpoint for one.
- No automated test touches a database. `checks.yml` gates a PR on the frontend e2e tests against a mocked
  api and the backend tests against a mocked session, and a publish on lint, typecheck, a build and a
  single-migration-head check. `smoke.yml` gates a deploy on the images starting, migrating and answering
  five URLs. Nothing checks that a query returns the right rows; that is
  `docs/code_debt/tests-need-a-database-branch.md`.
- Backups are whatever Neon's plan provides. Nobody has confirmed the retention window or tried a restore.
