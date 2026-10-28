# 7. Login is rate limited in process, per address only

## Status

accepted

## Context and problem statement

`POST /api/auth/login` needs no token and spends ~50ms in argon2 on every attempt, real username or not
(see `backend/docs/auth.md`). Unlimited, it is both a guessing endpoint and a cheap way to keep a 2 vCPU box
busy. Cloudflare's Free plan gives the zone one rate limiting rule, and it is on login (see
[deployment.md](../deployment.md#the-login-rate-limit-rule)), but it can only count per IP over 10 seconds. Nothing at the edge can say "30 an
hour", and the edge does not exist in dev.

## Considered options

1. **`limits` called from a FastAPI dependency, in-memory storage.**
2. **`slowapi`**, the usual FastAPI wrapper over the same `limits`.
3. **A hand-rolled dict of timestamps.**
4. **Redis-backed counters.**
5. **A second bucket keyed on the submitted username**, beside the per-address one.

## Decision outcome

Option 1, keyed on `client_ip()` and nothing else, at 5 a minute and 30 an hour
(`app/services/rate_limit.py`).

`slowapi` was the expected choice and was passed over for what it adds on top of `limits`. It works by
decorator and needs a `request: Request` parameter on the endpoint. Its `Retry-After` support wants a
`response: Response` parameter on any endpoint that returns a model. Its default 429 body is
`{"error": ...}` instead of the `{"detail": ...}` every other error here returns. A dependency raising
`HTTPException` gets the same moving window from the same library, in a dozen lines, and stays inside
the app's conventions. A hand-rolled limiter would mean owning the clock and expiry handling that
`limits` already gets right.

In-memory storage is correct because the image runs one uvicorn worker, so there is one set of counters.
Redis would be a fourth container on a 2 GB box, there to coordinate workers that do not exist.

The per-username bucket was rejected because registration is admin-only. The usernames are few and known,
the admin's included, so a bucket per username would let anyone lock any account out from anywhere by
sending wrong passwords. It would be a lockout tool, not a defence. One address is limited, and one
account is not.

## Consequences

- **A second uvicorn worker silently weakens the limit.** Each worker counts on its own, so the
  effective limit becomes N times 5 a minute. Moving off one worker means moving the counters to shared
  storage (`limits` has a redis backend) in the same change.
- Counters reset on every restart and deploy. An attacker gets a fresh 30 per hour per deploy, which is
  acceptable at this deploy rate.
- The limit is only as good as `client_ip()`. Behind Cloudflare it is the edge's `CF-Connecting-IP`, which
  a client cannot set (ADR-0005). Without `BEHIND_CLOUDFLARE` it is the socket peer, which in dev is your
  own machine and puts every caller in one bucket.
- An attacker with many addresses is not slowed by either layer beyond 5 a minute per address. That is the
  accepted gap. The per-username bucket was the one way to close it, and it costs too much.
