# 10. Backend tests run against a mocked session

## Status

accepted

## Context and problem statement

The backend had no tests. Its rules live in the routes, the auth dependencies and the services, and partly
in queries only Postgres runs. As for the frontend (ADR-0009), no database is reachable from CI, `main`
takes no writes from automation, and the Neon branch for tests does not exist yet (`docs/code_debt/`).

## Considered options

1. **A Neon branch for tests**, migrated and reset per run.
2. **A throwaway Postgres**: a docker container locally, a `services:` container in CI.
3. **SQLite.**
4. **Playwright's request api** against a running server.
5. **FastAPI's `TestClient`, with `get_session` overridden by a mock `AsyncSession`.**

## Decision outcome

Option 5, in `backend/tests/`. The app runs in process with no server. Every request goes through routing,
validation, the real JWT and admin checks, the login limiter and the services, and stops at the session.
A test chooses what `get` and `execute` return, and what `commit` raises.

Option 1 waits on the branch. Option 2 is more infrastructure than the tests need yet: docker on every
machine that runs them, and a CI service. Option 3 cannot hold the schema, which relies on Postgres for
uuid, timestamptz and a `lower(title)` unique index. Option 4 needs a server and a database behind it, so
it inherits option 1's problem without `TestClient`'s dependency overrides.

## Consequences

- The tests prove what the backend decides, not what Postgres does. The keyset `WHERE`, `limit + 1`, the
  `lower(title)` index, `ON DELETE CASCADE` and `ILIKE` matching run nowhere. A query that selects the
  wrong rows passes, because the test picked the rows. A 409 is an `IntegrityError` the test raised, not
  one the index raised.
- That half is still the code debt's: pointing these tests' session at a database branch is how it gets
  paid.
- A test that reads a statement, as the series search does through `.compile().params`, is asserting on
  how the service builds SQL. Keep those rare.
