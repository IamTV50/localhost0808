# Deployment

The site is live at `https://localhost0808.com`: a single VPS behind a Cloudflare Tunnel, images built in
GitHub Actions, Postgres on Neon. A merge to `production` builds, smoke-tests and ships with no person in the
loop. Changing the environment is the one deliberate exception, and it takes an ssh session.

This file covers how the deployment is built and why. The box's address and its deploy user are not in this
repo, which is public. They live in the four repo secrets and in an unversioned setup log, which records every
command that was run with its real values. Where a command below needs them, it says `<deploy-user>@<vps>`.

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
- [The visitor IP on the index page](#the-visitor-ip-on-the-index-page)
- [Open items and debt](#open-items-and-debt)

## What gets deployed

Three containers from one `docker-compose.yml` at the repo root. Nothing is built on the server. See
[ADR-0004](adr/0004-images-built-in-ci-and-pulled-by-the-vps.md).

| service | image | what it is |
| --- | --- | --- |
| `backend` | `ghcr.io/iamtv50/localhost0808-backend` | uvicorn running `app.main:app` on :8000, published nowhere |
| `frontend` | `ghcr.io/iamtv50/localhost0808-frontend` | caddy serving the built SPA, and proxying `/api` to `backend:8000` |
| `cloudflared` | `cloudflare/cloudflared:latest` | the tunnel to Cloudflare's edge; no inbound ports |

Both built images are tagged `production`, which moves with the branch, and `sha-<short>`, which does not.
`IMAGE_TAG` chooses between them and defaults to `production`.

The database is not one of them. Postgres lives on Neon and is reached over the network, so there is no
volume, no backup job, and nothing on the box holding state.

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
  services are `restart: unless-stopped`.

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
  -> caddy      :80           static files, or /api/* onward
  -> uvicorn    :8000         fastapi
  -> neon                     postgres, over tls
```

There is nothing to firewall beyond ssh. cloudflared dials out to Cloudflare and the tunnel runs over that
connection, so no port is open to the internet. The only published port in compose is `127.0.0.1:8080:80`.
It is bound to loopback and exists for local testing and for `ssh -L 8080:127.0.0.1:8080 <deploy-user>@<vps>`
when something needs looking at on the server. The backend publishes nothing at all and is reachable only
through caddy.

The domain was bought at Porkbun. Its nameservers are delegated to a Cloudflare zone on the Free plan, which
a token-mode tunnel needs. Porkbun's parking records were deleted. The `MX` and `v=spf1` records stay, for
Porkbun's email forwarding. Cloudflare's CNAME flattening lets them sit beside the tunnel's apex CNAME.

The tunnel is in token mode, so its ingress config lives in the Zero Trust dashboard and no tunnel config file
lives in this repo. It has one published application:

| field | value |
| --- | --- |
| hostname | `localhost0808.com`, the apex |
| type | `HTTP` |
| URL | `frontend:80` |

`frontend:80` is the compose service name, resolved by docker's DNS from inside the cloudflared container.
It is not the VPS's address. That would send the request out of the box and back at a port bound to
loopback, which defeats the point of the tunnel.

`HTTP` there still serves an https site. TLS ends at Cloudflare's edge, which holds a free Universal SSL
certificate. The edge reaches cloudflared through the tunnel, which is always encrypted. The last hop, from
cloudflared to caddy, is plain HTTP on the docker bridge and never leaves the machine. A certificate for the
name `frontend` is not something any CA issues, hence `auto_https off` in the Caddyfile. The zone's SSL mode
is **Full**, never Flexible, and **Always Use HTTPS** is on.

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
| `checks.yml` | every PR, every push to `main`, and called before a publish | lint, typecheck and build the frontend; `uv sync --frozen`, import the app, and check there is exactly one alembic head |
| `build-and-publish.yml` | push to `production`, or by hand | runs `checks.yml` in full, builds both images, pushes them to ghcr as `production` and `sha-<short>`, prunes untagged versions |
| `deploy-to-vps.yml` | a successful `build-and-publish` on `production`, or by hand | calls `smoke.yml` on the exact `sha-` tag, then ssh's to the box |
| `smoke.yml` | called by the deploy | starts that tag against a throwaway postgres and asks it for `/api/health`, `/api/health/db`, `/` and `/notes` |
| `dependabot.yml` | monthly | one grouped PR for frontend dependencies; tailwind and typescript majors held back for a manual upgrade |

On PRs and `main`, `checks.yml` runs only the half a change touches. It gates with a job-level `if:` rather
than `paths:`, because a skipped job counts as passing and a skipped workflow would leave a required check
waiting. Before a publish it always runs both halves.

**Merging to `production` is the whole deploy procedure.** The VPS is not told to pull until the smoke test
has started those exact images and got a 200 from each URL. The tag it tested is the tag the deploy pins,
and that tag is also named in the run summary, so the sha to pin during an incident is readable without an
ssh session. The last hop runs this on the box:

```sh
cd ~/localhost0808
git pull --ff-only          # for compose and the migration scripts
docker compose pull
docker compose up -d --wait --wait-timeout 300
docker compose ps
```

with `IMAGE_TAG=sha-<short>` set in that shell, which compose prefers over `.env`.

- **`--ff-only`**: a dirty or diverged checkout on the box stops the deploy instead of being merged over. The
  untracked `.env` is unaffected. If you have edited a tracked file on the box, the deploy goes red here and
  the site keeps running the old image. Fix it with `git status`, then `git checkout -- <file>`.
- **`docker compose pull`** is not optional. `up -d` alone will happily keep running whatever image is
  already on disk.
- **`--wait`** blocks until every healthcheck passes and exits non-zero if one does not, so an unhealthy
  stack is a red run rather than a green one over a dead site.

`deploy-to-vps.yml` also has a `workflow_dispatch` trigger with an optional `tag` input, for a redeploy or a
rollback without a merge: *Actions -> deploy-to-vps -> Run workflow*. It smoke-tests that tag first, the
same as an automatic run.

### What the runner needs

Four repo secrets, all set:

| secret | what |
| --- | --- |
| `VPS_HOST` | the address the runner dials |
| `VPS_USER` | the deploy user |
| `VPS_SSH_KEY` | the private half of a key used only by the deploy, and nothing that is also on a laptop |
| `VPS_KNOWN_HOSTS` | the box's host keys, so the job cannot be steered at whatever else answers on that address |

The key was generated on the box, its public half was appended to `authorized_keys`, and the private file was
deleted once it was in the secret:

```sh
# on the vps, as the deploy user
ssh-keygen -t ed25519 -C "github-actions-deploy" -f ~/.ssh/gha_deploy -N ""
cat ~/.ssh/gha_deploy.pub >> ~/.ssh/authorized_keys
cat ~/.ssh/gha_deploy            # into VPS_SSH_KEY, then rm ~/.ssh/gha_deploy

ssh-keyscan <vps> 2>/dev/null    # into VPS_KNOWN_HOSTS
```

Run `ssh-keyscan` on the box itself, not from a laptop. Nothing else can answer that way, and Git Bash's
`ssh-keyscan` is too old to negotiate with an OpenSSH 10 server. It fails with
`choose_kex: unsupported KEX method` and prints no keys. Compare
`ssh-keyscan <vps> 2>/dev/null | ssh-keygen -lf -` against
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
ssh <deploy-user>@<vps>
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
and `true` on the VPS, and `DATABASE_URL` names whichever Neon branch that environment talks to.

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

Then load `https://localhost0808.com` and log in. Logging in is the only check that exercises the whole
chain end to end. A deep link like `/notes` should reload without a 404, which proves caddy's `try_files`
fallback.

## Rolling back

Every push to `production` leaves a `sha-<short>` tag behind. The easiest rollback is
*Actions -> deploy-to-vps -> Run workflow* with that tag, which smoke-tests it and deploys it. On the box,
rolling back is an env edit and a restart:

```sh
nano .env                # IMAGE_TAG=sha-abc1234
docker compose up -d --wait
```

It takes seconds, with no build, and the pin holds until you put `production` back. The tags are in the
workflow's run summary, or under the repo's Packages. The next merge to `production` deploys over the pin,
though, because the deploy passes its own tag and does not read that line. So a pin is for an incident, not
for parking.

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
docker image prune -f                 # reclaim disk after a few deploys
```

Logs are json-file, capped at 10 MB x 3 per service, so they cannot fill the disk. The box authenticates to
ghcr through `docker login`, which is stored in `~/.docker/config.json`, using a classic PAT scoped to
`read:packages` only. Classic rather than fine-grained, because ghcr's fine-grained support fails as a
confusing 403.

## Rebuilding the box

Moving to another provider, upgrading to a bigger box, or recovering from a factory reset all mean
rebuilding the server. Almost nothing about it is specific to the server. The domain, the Cloudflare zone,
the tunnel and its route, the registry, the images, the database and the PATs all live elsewhere and come
back unchanged. The tunnel's route names `frontend:80` on a docker network, not a machine. Paste the same
`TUNNEL_TOKEN` into the new box's `.env`, and the old connector drops off as the new one registers. Nothing
in DNS changes, so there is no propagation to wait for.

What has to be redone:

1. **ssh key first, on the laptop.** netcup authenticates the first root login with a password. Check
   `ls ~/.ssh/id_*.pub` before assuming a key exists. Skipping this check caused the one lockout.
2. **First login as root**, change the emailed password, and
   `apt install -y sudo git ufw unattended-upgrades ca-certificates curl`, because Debian minimal ships none
   of them. Install `sudo` before disabling root.
3. **Create the deploy user** in `sudo`, and paste the public key into its `authorized_keys`. `.ssh` must be
   `700` and the file `600`, because sshd silently ignores a key file others can read. `ssh-copy-id` will
   not work, because it needs the password auth that is about to go. Prove the new login and `sudo whoami`
   in a second terminal.
4. **Harden ssh** with the drop-in above, run `sshd -t`, then `systemctl restart ssh`. Keep the root session
   open until a third terminal has logged in as the new user.
5. **ufw**: `allow OpenSSH` *before* `enable`. **unattended-upgrades**, **swap**.
6. **Docker** from `download.docker.com/linux/debian`, `usermod -aG docker`, `systemctl enable --now docker`.
   Then log out of ssh entirely, because group membership is only read at login.
7. **Clone, log in to ghcr, configure**: clone the repo, `git checkout production`, run `docker login ghcr.io`
   with the `read:packages` PAT, then
   `cp .env.template .env && chmod 600 .env`. Fill it in with `openssl rand -hex 32` for `JWT_SECRET_TOKEN`,
   which must be at least 32 characters.
8. **Generate a new deploy key and new host keys**, then update `VPS_HOST`, `VPS_SSH_KEY` and `VPS_KNOWN_HOSTS`
   (and `VPS_USER` if it changed), as in [What the runner needs](#what-the-runner-needs).
9. Run **`docker compose pull && docker compose up -d --wait`**. Then do the checks in
   [Checking it worked](#checking-it-worked), and `sudo reboot` to prove it comes back on its own.

The full record, with every command, its real values and the two places it went wrong, is in the
unversioned setup log.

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

- **`DATABASE_URL` on the box points at Neon's `main`, not `production`.** That was convenient at launch,
  because `main` already had accounts and data. It is wrong as a steady state, because the live site writes
  to the branch development happens on. To switch:
  1. Point `DATABASE_URL` at `production` and follow [Changing an env value](#changing-an-env-value). The
     backend migrates the empty branch on start.
  2. Create the first admin. `/api/users/register` needs an admin's token, so an empty database has no way
     in except the one-off command in `backend/docs/auth.md`, run with
     `docker compose run --rm backend python -c "..."`.
- **The reboot test has not been run.** Everything it depends on is in place: docker is enabled at boot,
  every service has `restart: unless-stopped`, and the swap line is in `/etc/fstab`. But it has not been
  tried.
- **The checkout on the box authenticates with a classic `repo` token**, which can also write to the repo.
  A read-only deploy key on the repo is the tighter option. Once the repo is public, neither is needed.
  The ghcr packages have their own visibility setting, so the `read:packages` login stays until they are made
  public too.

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
- The PATs expire, and nothing warns you. The symptom is a `docker compose pull` or `git pull` that suddenly
  401s, which turns the deploy red.
- `cloudflare/cloudflared:latest` is unpinned, so a `docker compose pull` can change it underneath you.
  The two built images pin their bases by tag (`node:22-alpine`, `caddy:2-alpine`,
  `python:3.12-slim-bookworm`, uv `0.9.26`). That is looser than a digest, but it is not `latest`.
- Secrets are plaintext in `.env`, with no rotation story and no secret manager.
- There is no rate limiting anywhere, on an API that is publicly reachable. `/api/auth/login` is the one
  that matters. With registration closed, it is the only remaining account oracle, so the argon2 timing gap
  described in `backend/docs/auth.md` is worth closing too.
- There is no log aggregation and no alerting. `docker compose logs` is the whole story.
- There is no uptime monitoring, though `/api/health/db` is a ready-made endpoint for one.
- There are no automated tests. `checks.yml` gates a publish on lint, typecheck, a build, an import of the
  app and a single-migration-head check. `smoke.yml` gates a deploy on the images starting, migrating and
  answering four URLs. Together they catch a broken build and a broken startup, and nothing about
  behaviour. Testing is still by hand.
- Backups are whatever Neon's plan provides. Nobody has confirmed the retention window or tried a restore.
