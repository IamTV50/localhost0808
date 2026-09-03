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

## Considered options

1. **Build on the server**, as before, with swap to absorb the peak.
2. **Build in GitHub Actions, push to GitHub Container Registry (ghcr.io), pull on the vps.**
3. **Build in GitHub Actions, push to Docker Hub.**
4. **Build locally on the dev machine and `docker save`/`scp`/`docker load` to the vps.**

## Decision outcome

Option 2. `.github/workflows/publish.yml` builds both images on every push to `production` and pushes them
to `ghcr.io/iamtv50/localhost0808-{backend,frontend}`. `docker-compose.yml` names those images and no
longer builds anything; `docker-compose.build.yml` is an override that adds `build:` back for local work on
a Dockerfile.

ghcr over Docker Hub (option 3) because the repo is already on GitHub: `GITHUB_TOKEN` authenticates the
push with no secret to create or rotate, the package inherits the repo's access, and Docker Hub's free tier
adds a pull-rate limit for nothing in return. Neither registry costs money at this size.

Option 4 was rejected for being a manual step that cannot be a required check. Option 1 is what this
replaces.

**The packages stay private, because the repo is private.** A container image is the source: the backend's
`app/` is copied in verbatim and the frontend's bundle is readable. Making the packages public would make
them free of quota and anonymously pullable, which is tempting and is the wrong trade while the repo is not
public. The vps therefore authenticates with a classic PAT scoped to `read:packages` and nothing else.

**Publishing is not deploying.** The workflow ends at the registry. The vps pulls when told to, by hand.
Automating the last hop is a few lines of ssh in the same workflow and was deliberately not written: with
images prebuilt and rollback reduced to an env edit, a deploy is already about twenty seconds, so
auto-deploy buys very little and spends the property that a bad merge to `production` cannot take the site
down on its own.

## Consequences

- The 2 GB build ceiling is gone. It is now a constraint on `ubuntu-latest`, which has 16 GB. Swap on the
  vps stays worth having, but nothing depends on it.
- **Rollback stops being a build.** `IMAGE_TAG=sha-abc1234` in `.env` plus `docker compose up -d` runs a
  known-good image in seconds. The moving `production` tag is the default; a pinned sha tag holds until
  changed, which is the correct behaviour during an incident.
- `docker compose up -d` on the server no longer picks up new code. `docker compose pull` first, or nothing
  changes - the tag moved, the local image did not.
- A deploy now needs the vps to be logged in to ghcr. That is one `docker login` whose credentials live in
  `~/.docker/config.json`, and a PAT that expires and will one day need replacing.
- Merging to `production` is now the publish trigger, so that branch stops being a bookmark and starts
  being a release. `checks.yml` gates it - lint, typecheck, build, and the migration-head check run before
  any image is pushed.
- A private repo gets 500 MB of package storage on the free plan. Layers are shared across tags so the
  steady state is roughly one image each, but untagged leftovers accumulate; `publish.yml` prunes them.
  Pull bandwidth is charged too, and is small in practice because an app-only change moves one thin layer.
- Migrations are untouched by all of this. They still run by hand, still never at startup, and an image is
  now capable of being rolled back to a version whose schema expectations no longer match the database.
  That gap is real and is the reason `alembic downgrade` stays a deliberate separate decision.
