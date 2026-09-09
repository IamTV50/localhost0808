# 5. The visitor ip comes from CF-Connecting-IP, not a proxy hop count

## Status

accepted

## Context and problem statement

[ADR-0003](0003-one-origin-behind-caddy.md) put caddy in front of the api and predicted that
`TRUSTED_PROXY_HOPS` would become topology-dependent. On the first real deploy it turned out worse than
topology-dependent. `GET /api/visitor` showed `172.18.0.3`, a docker bridge address, to every visitor of
the one page the site exists to show.

The setting counted entries from the right of `X-Forwarded-For`. Measured against Cloudflare's own view of
the same connection at `/cdn-cgi/trace`, `2` returned the socket peer - which the code only does when the
header holds fewer than two entries - and `1` returned a container address. Together those say the header
reaching caddy was empty: cloudflared does not pass the edge's `X-Forwarded-For` through the tunnel, and
caddy then appends its own peer, leaving one useless entry.

So no value of the hop count could have worked. Raising it makes the fallback more likely, not less, and
there is no number that recovers an address the header never carried. The value was reasoned rather than
measured, and `docs/deployment.md` had said so since it was written.

## Considered options

1. **Read `CF-Connecting-IP`, gated by a `BEHIND_CLOUDFLARE` flag, and delete the hop counting.**
2. **Read `CF-Connecting-IP`, keep `X-Forwarded-For` beneath it** as the not-behind-Cloudflare fallback,
   gated by the existing `trusted_proxy_hops > 0`.
3. **Verify the socket peer against Cloudflare's published IP ranges** instead of carrying a flag.
4. **Run uvicorn with `--proxy-headers`** and let it populate `request.client.host`.

## Decision outcome

Option 1. Cloudflare's edge sets `CF-Connecting-IP` on every request and overwrites whatever the client
sent, so it cannot be forged from the internet, and reading it needs no hop counting and no assumption
about how many proxies are in the chain - which is the whole class of bug being removed. The flag states a
fact the operator already knows, where the hop count was an inference about it.

Option 2 was the original proposal in the bug report and is the one this decision deliberately went past.
It keeps an integer whose value no longer decides anything - `1`, `2` and `7` would all mean "yes" - which
is a trap for the next operator, who will try to tune it. Its fallback branch is also unreachable in every
mode this repo supports: `vite.config.ts` sets no `xfwd`, so dev has no `X-Forwarded-For` at all, and in
the no-tunnel compose mode the only callers are CI and an `ssh -L` tunnel, both of which yield the same
loopback or docker address the socket peer already gives. Deleting it removes dead code, not optionality.

Option 3 cannot work here at all, which is worth recording because it is the option a reviewer raises. The
backend's peer is caddy and caddy's peer is cloudflared, both container addresses - a Cloudflare edge
address is never visible to anything in this stack, so there is nothing to match a range against.

Option 4 pushes the same empty `X-Forwarded-For` into `request.client.host` and makes the fallback worse
rather than better. `docker-entrypoint.sh` passes `--no-proxy-headers` explicitly, because uvicorn enables
them by default and the fallback is only honest if that value is the real socket peer.

## Consequences

- `/api/visitor` is correct only behind Cloudflare. Behind any other edge it reports the socket peer, and
  moving off Cloudflare reopens this decision - `X-Forwarded-For` handling would want writing fresh against
  a measured chain, not restoring from git, since the deleted version never produced a correct answer.
- `BEHIND_CLOUDFLARE` defaults to `false`, so a directly-reachable backend cannot be told what to believe.
  The cost is that an operator who forgets the line on a tunnel deployment gets a container address rather
  than a wrong-but-plausible one, which is the failure this ADR would rather have.
- It is a bool, so it can never be left blank: `BEHIND_CLOUDFLARE=` is a startup error, not a default.
- `--no-proxy-headers` is now load-bearing rather than incidental. Turning it back on would let a forged
  `X-Forwarded-For` rewrite the peer the app falls back to.
- The returned string is not validated as an address. Behind the edge it is always one, and the index page
  renders it as text, so a parser would only add a way for a legitimate address to become `unknown`.
- Nothing checks the anti-forgery property automatically. `smoke.yml` brings the stack up configured as
  not-behind-Cloudflare and is where an assertion would go if that changes.
