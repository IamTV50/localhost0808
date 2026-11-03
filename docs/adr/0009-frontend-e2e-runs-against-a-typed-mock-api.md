# 9. Frontend e2e tests run against a typed mock api

## Status

accepted

## Context and problem statement

Every dependabot bump of the frontend meant clicking through every page by hand. Playwright can do the
clicking, but it needs an api to answer. The only databases are Neon branches: `main` is shared and takes
no writes from automation, CI reaches none of them, and a test that writes would leave rows behind.

## Considered options

1. **The real backend, against a database branch.**
2. **MSW**, through `openapi-msw` and `@msw/playwright`.
3. **Playwright's own `page.route`, behind a small layer typed from the spec.**

## Decision outcome

Option 3, in `frontend/tests/fixtures/api.ts`. `api.on()` accepts only spec paths, the success statuses
the spec declares for them, and the body the spec gives that status, so a mock that drifts from the api
fails `tsc` (ADR-0008). Every `/api` request a test does not mock fails the test. The vite proxy behind
the tests points at a closed port, so nothing reaches a real backend even by accident.

The Playwright MCP uses the same layer. Its `--init-page` (`frontend/tests/mcp/initPage.ts`) puts a
small stateful in-memory api in every tab it opens, so an agent can click through the app with no backend
and no database.

Option 1 was rejected for now. It needs a database branch dedicated to tests, reset between runs, and
reachable from CI. None of that exists yet (`docs/code_debt/`). Option 2 does what option 3 does, with
three more dependencies and a service worker.

## Consequences

- These tests prove the frontend against the api's declared shape, not against its behaviour. A backend
  that returns the right shape with the wrong rows passes, so that half belongs to backend tests.
- Error mocks take only the statuses a route declares, plus 500, and answer with `{detail}`. For a 422
  that stands in for FastAPI's list of errors, which the frontend reads the same way.
- The in-memory api is a second, simplified implementation of the backend's rules. It is a tool for
  agents, not a reference, and is allowed to be wrong about edge cases.
