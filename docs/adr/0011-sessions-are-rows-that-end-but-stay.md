# 11. Sessions are rows that end but stay

## Status

accepted

## Context and problem statement

An access token lived an hour and nothing renewed it, so an active user was sent to login at minute 60
(issue #47). A refresh token in an `HttpOnly; Secure; SameSite=Strict` cookie fixes that. The issue also
asked for sessions that can be ended from the server:
- a password change or an admin's reset ends every session
- a user can see their sessions and revoke any of them
- an admin can revoke anybody's

A stateless token cannot be ended before its `exp`, so sessions had to exist somewhere the server reads.
Two more questions follow from that. What happens to a session once it has ended? And where does the
access token live in the browser?

## Considered options

1. **A `sessions` table. Both tokens name a row by `sid`, and every check reads it.**
2. **A `token_version` on `users`**, compared on every check. It can end every session of a user, but
   not one session, and it lists nothing.
3. **Rows only for refresh, with a stateless access check.** That is one query fewer per request, and a
   revoked session keeps working for up to 15 minutes.
4. For ended rows: **delete them**, or **flag them and keep them**.
5. For the access token: **`sessionStorage`**, or **memory only**.

## Decision outcome

Option 1, ended rows flagged and kept, and the access token in `sessionStorage`.

**Every request reads its session row.** This is the one primary-key query, with the user and the role
joined in, that `get_current_user` already spent loading the user. Revocation therefore counts at the
next request. Option 3 saves nothing worth a 15-minute window after "revoke" or a password change has
said the session is over.

**Ended rows are flagged, never deleted.**
- `is_expired`, `date_expired` and `date_revoked` say how and when each session ended, so the table is
  also the record of who signed in, from where, and how each session ended.
- A lapse is marked lazily: by the refused refresh that finds it, and by a `sweep()` on every login and
  refresh.
- No read trusts the flag alone; every read applies the deadlines as well. That is what lets this work
  without a scheduler, which this deployment has nowhere to run.

**The access token stays in `sessionStorage`.** Memory-only buys little: script injected into the page
runs on the same origin, so it could call `/api/auth/refresh` itself and read the answer. A new tab no
longer needs a token of its own, because it trades the cookie for one on load.

## Consequences

- One extra index scan per login and refresh for the sweep, over the partial index on rows still in
  play.
- Each authenticated request may write `date_last_used`, at most once a minute per session, so that the
  idle hour runs from the last request.
- The table only grows. Pruning rows ended long enough ago, for example nightly with `pg_cron` after 90
  days, is `docs/code_debt/ended-sessions-are-never-pruned.md`.
- Deleting a user cascades to their sessions, so the record of a deleted account goes with it.
- Remember me is 30 days from login with no idle timeout, through a persistent cookie. Anyone holding
  that cookie, a stolen one included, keeps the session until it is revoked or the 30 days run out.
  Rotation detection is the later fix, and it needs the latest `jti` stored on the row.
- The mocked backend tests (ADR-0010) never run the session SQL: `live()`, `sweep()`, the users list's
  `EXISTS`. They were checked once against `claudes-playground` by hand, which is the same debt
  `docs/code_debt/tests-need-a-database-branch.md` already records.
