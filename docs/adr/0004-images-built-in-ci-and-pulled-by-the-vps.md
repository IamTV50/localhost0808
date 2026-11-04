# 4. Images are built in CI and pulled by the vps

## Status

accepted

## Context and problem statement

The first packaging of this app put `build: ./backend` and `build: ./frontend` in `docker-compose.yml`,
so a deploy was `git pull && docker compose up -d --build` on the server. That is the smallest thing that
works, and on the target box it is the wrong size.

The target is a netcup VPS nano G11s: 2 GB RAM, 2 vCPU. `pnpm install` plus `tsc -b` plus `vite build`
wants close to a gigabyte, Node sizes its heap from total RAM and will reach for more than is there, and on
an update all of that runs *while the old containers are still serving*. Swap keeps it from being fatal but
not from being slow, and the failure mode is the running site getting starved by its own replacement.

The second cost is worse than the first. With nothing tagged and no registry, a rollback is also a build:
several minutes, on the same starved box, at the exact moment something is broken.

So: where do the images get built, and what does the server run?

This ADR was later amended rather than superseded. It first stopped at the registry - publishing was not
deploying, and the last hop was an ssh session. The images are still built in CI and still pulled by the
vps, so the decision below is unchanged; what changed is who does the pulling, and that reasoning is kept
here rather than split into a second record that would have to agree with this one.

## Considered options

1. **Build on the server**, as before, with swap to absorb the peak.
2. **Build in GitHub Actions, push to GitHub Container Registry (ghcr.io), pull on the vps.**
3. **Build in GitHub Actions, push to Docker Hub.**
4. **Build locally on the dev machine and `docker save`/`scp`/`docker load` to the vps.**

## Decision outcome

Option 2. `.github/workflows/build-and-publish.yml` builds both images on every push to `production` and
pushes them to `ghcr.io/iamtv50/localhost0808-{backend,frontend}`. `docker-compose.yml` names those images
and no longer builds anything; `docker-compose.build.yml` is an override that adds `build:` back for local
work on a Dockerfile.

ghcr over Docker Hub (option 3) because the repo is already on GitHub: `GITHUB_TOKEN` authenticates the
push with no secret to create or rotate, the package inherits the repo's access, and Docker Hub's free tier
adds a pull-rate limit for nothing in return. Neither registry costs money at this size.

Option 4 was rejected for being a manual step that cannot be a required check. Option 1 is what this
replaces.

**The packages stay private, because the repo is private.** A container image is the source: the backend's
`app/` is copied in verbatim and the frontend's bundle is readable. Making the packages public would make
them free of quota and anonymously pullable, which is tempting and is the wrong trade while the repo is not
public. The vps therefore authenticates with a classic PAT scoped to `read:packages` and nothing else.

**Publishing is now deploying, and that was a deliberate trade.** This ADR originally stopped at the
registry: the vps pulled when told to, by hand, so a bad merge to `production` sat in ghcr instead of
replacing a running site. That property has been spent. `deploy-to-vps.yml` runs on a successful
`build-and-publish`, and a merge to `production` becomes the live site with no ssh session and no click.

What was taken for it is a gate a human could not perform anyway. `checks.yml` runs lint, typecheck, build
and the migration-head check against the *source*; it never starts the artefact, so a human clicking a
deploy button after a green `checks` is not a review, only a delay. `smoke.yml` sits between the publish
and the pull instead: it starts the exact `sha-` tag that was just pushed against a throwaway postgres,
waits for both healthchecks, and asks for `/api/health`, `/api/health/db`, `/` and one deep link. The vps
is not told to pull until that has passed, and the tag it tested is the tag the deploy pins - so the run
summary names what is live.

The tag matters. `production` moves, so a smoke test against it is not necessarily a test of what the
deploy will pull; the immutable `sha-<short>` string goes into both jobs.

What this does not buy is any confidence about behaviour. A feature can be wholly broken and start
cleanly. That gap belongs to tests this repo does not have yet, and is why the deploy is worth gating but
not worth trusting blindly.

## Consequences

- The 2 GB build ceiling is gone. It is now a constraint on `ubuntu-latest`, which has 16 GB. Swap on the
  vps stays worth having, but nothing depends on it.
- **Rollback stops being a build.** `IMAGE_TAG=sha-abc1234` in `.env` plus `docker compose up -d` runs a
  known-good image in seconds. The moving `production` tag is the default; a pinned sha tag holds until
  changed, which is the correct behaviour during an incident.
- `docker compose up -d` on the server still does not pick up new code on its own - `docker compose pull`
  first, or the tag moved and the local image did not. That is now a property of the command rather than
  of a deploy, which does both from the runner.
- A deploy now needs the vps to be logged in to ghcr. That is one `docker login` whose credentials live in
  `~/.docker/config.json`, and a classic PAT with no expiry, which needs replacing only if it leaks.
- Merging to `production` is now the publish trigger, so that branch stops being a bookmark and starts
  being a release. `checks.yml` gates it - the tests, lint, typecheck, build, and the migration-head check
  run before any image is pushed.
- A private repo gets 500 MB of package storage on the free plan. Layers are shared across tags so the
  steady state is roughly one image each, but untagged leftovers accumulate; `build-and-publish.yml` prunes
  them. Pull bandwidth is charged too, and is small in practice because an app-only change moves one thin
  layer.
- **The backend image migrates on start.** `docker-entrypoint.sh` runs `alembic upgrade head` and then
  execs uvicorn, so a schema change ships with the code that needs it and the "only when the pull brought a
  migration" judgement call is gone from every deploy - the step most likely to be skipped at the wrong
  moment. `set -e` means a failed migration kills the container instead of serving against a schema it does
  not match; the entrypoint is `CMD`, not `ENTRYPOINT`, so an explicit command replaces it whole and
  `docker compose run --rm backend alembic downgrade -1` still downgrades.
- **Rolling back across a migration is now a hard failure rather than a silent mismatch.**
  `IMAGE_TAG=sha-abc1234` starts an older image whose alembic scripts do not contain the revision recorded
  in the database, and `alembic upgrade head` refuses to run from a revision it cannot find. With
  `restart: unless-stopped` that is a restart loop, and `depends_on: service_healthy` keeps the frontend
  down with it. So a rollback past a migration means `alembic downgrade` first, or fixing forward. That is
  worse than the old mismatch in one way and better in another - it fails loudly instead of serving wrong
  answers - and it is the price of migrating on start.
- **A GitHub Actions secret is now a shell on the server.** A dedicated ed25519 key, whose private half
  exists only as `VPS_SSH_KEY`, and whose host key is pinned into the runner's `known_hosts` from
  `VPS_KNOWN_HOSTS` so the job cannot be steered at another box. The deploy job runs with
  `permissions: {}`. The residual risk is that a leaked secret is a login. Restricting the key server-side
  to the deploy script, with a `command="..."` prefix in `authorized_keys`, closes that and has not been
  done yet.
