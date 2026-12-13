# 3. One origin behind caddy, so the api needs no CORS

## Status

accepted

## Context and problem statement

The app is two processes. In dev they look like one origin because `vite.config.ts` proxies `/api` to
:8000, and the code was written on that footing: `frontend/src/lib/api.ts` calls `` fetch(`/api${path}`) ``
with no host, and `backend/app/main.py` has no CORS middleware at all.

Packaging the app for a VPS removes the dev server, and with it the thing that made those two halves one
origin. Something has to take its place, or the SPA and the API become two origins and every assumption
above stops holding.

The deployment target is small and fixed: a 2 GB / 2 vCPU VPS with a Cloudflare Tunnel as the public edge,
so there is no TLS or public port to manage on the box, and one hostname is as cheap as two.

## Considered options

1. **Caddy serves the built SPA and reverse-proxies `/api` to the backend.** One origin, one hostname.
2. **FastAPI serves the built SPA** through `StaticFiles` with an SPA fallback. One origin, one container.
3. **Two origins, `CORSMiddleware` on the backend**, with the API's public URL injected into the SPA at
   runtime by an entrypoint writing a `config.js`.
4. **Cloudflare Tunnel path-based ingress**, routing `/api/*` to the backend and the rest to a static server.

## Decision outcome

Option 1. The frontend image is Caddy with `dist/` in `/srv`; `/api/*` and `/f/*` are reverse-proxied to
`backend:8000` on the compose network, and everything else falls through to `try_files {path} /index.html`.
`/f/*` is the public file links, which live outside `/api` because the link is what a person hands on.

Option 3 was the one seriously weighed against it, and it was rejected on cost rather than taste. It is not
one mechanism but four: CORS middleware and an allowed-origins list, a second public hostname and tunnel
route, a runtime config-injection script, and a preflight round-trip on every non-simple request. It also
breaks the deployment's env story — `VITE_*` values are inlined into the bundle at build time, so an API
URL held that way cannot be changed by editing a file over ssh, only by rebuilding the image. The whole of
option 1 is one short `Caddyfile`, and it makes all four of those unnecessary.

Option 2 is genuinely smaller — no new dependency, since `StaticFiles` ships with FastAPI — but it welds the
two halves into one image, so a copy change rebuilds the API, and the frontend stops being a deployable unit.
Option 4 keeps routing in the Cloudflare dashboard where git cannot see it, and still needs a static file
server for the SPA, so it does not remove the component it was meant to remove.

## Consequences

- `api.ts` and `main.py` are unchanged. No CORS middleware exists, and none should be added — under one
  origin it would be dead configuration, which is worse than none.
- The SPA has no runtime configuration mechanism whatsoever, and needs none. Nothing in the browser bundle
  varies per environment, so the same image is correct on any host.
- `vite.config.ts`'s proxy, for the same two prefixes, is now the dev-only half of a rule enforced in two places. `VITE_DEV_API_TARGET`
  makes the dev target configurable; a build never reads it.
- Uploaded files are served from the app's own origin, so one that runs scripts would run them as the app.
  `/f/*` and the preview therefore render only an allowlist of types inline, and send everything else, SVG and
  HTML included, as a download (`backend/docs/shares.md`).
- The backend does not know the host it is reached at, so a file link leaves the api as a path and the page
  puts its own origin in front.
- The backend is reachable only through Caddy. It publishes no port, which is why it is safe for it to have
  no auth on `/api/health`.
- Every request now arrives from a container, so the socket peer is never the client and `/api/visitor`
  cannot read one. This was first addressed with a `TRUSTED_PROXY_HOPS` count over `X-Forwarded-For`, which
  the first real deploy proved could not work at any value; the address now comes from `CF-Connecting-IP` —
  see [ADR-0005](0005-the-visitor-ip-comes-from-cloudflare.md).
- Adding a second frontend, or a mobile client that cannot share the origin, would reopen this decision and
  bring option 3 back with it.
