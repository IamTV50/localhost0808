# 11. The access token stays in sessionStorage, and nothing is revocable yet

## Status

accepted

## Context and problem statement

An access token lived an hour and nothing renewed it, so someone using the app was sent to login on the
first request after minute 60. Issue #47 adds a refresh token in an `HttpOnly; Secure; SameSite=Strict`
cookie, with a 15-minute access token, a 60-minute idle timeout and a 12-hour cap (`backend/docs/auth.md`).
That raised two questions. The first is where the access token lives now. `auth.md` had planned to move it
into memory. The second is whether logout and password changes should end sessions server-side.

## Considered options

1. **Refresh cookie, access token stays in `sessionStorage`, no revocation.**
2. **Refresh cookie, access token held in memory only.**
3. **A sliding session**: re-issue the one access token on activity, with no refresh token.
4. **Option 1 plus revocation**: a `token_version` on `users`, or a table of issued tokens.

## Decision outcome

Option 1.

Memory (option 2) was the textbook answer, and it buys little here. Its point is that script injected into
the page cannot read the token. But the same script runs on our origin, so it can call `/api/auth/refresh`
itself and read the fresh token from the answer. It would also cost a refresh on every reload and in every
new tab, for nothing an attacker in the page does not already have.

The sliding session (option 3) is about the same amount of work. It leaves the only token in
`sessionStorage`, and a stolen token can then keep refreshing itself for as long as the thief keeps it
busy. With option 1, the token that can renew is one no script can read. A stolen access token is good for
at most 15 minutes.

Revocation (option 4) is a separate decision, and #47 has no need of it. Without it, logout clears the cookie, and an access
token already issued lives out its 15 minutes. That is strictly better than before, when the one stealable
token lived 60.

## Consequences

- A password change or an admin's reset does not end other sessions. They keep refreshing until they sit
  idle for an hour or reach the 12-hour cap, and the confirmations in the UI say so. "Log out every
  session" (`token_version`) stays on `auth.md`'s later list, and doing it changes this record.
- Logout ends this browser's session only, and only once its last access token expires.
- Each tab still holds its own access token, so a new tab lands on login even while the cookie is alive.
  Signing a new tab in from the cookie would be one `refreshSession()` on load. It was left out to keep
  today's per-tab behaviour.
- Moving the token to memory later is still a change to `lib/tokenStore.ts` and `auth/session.ts` alone.
