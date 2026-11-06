# Tests need a database branch of their own

Nothing automated runs against a database. The frontend e2e tests and the Playwright MCP answer every
`/api` call from a mock (ADR-0009). The backend tests hand every route a mocked session (ADR-0010). The
first proves the frontend against the api's shape, the second proves what the backend decides with the
rows it is given, and neither proves a single query.

What this is waiting on is a Neon branch that belongs to tests. It is a child of `production`, like
`claudes-playground`, and is reset to its parent before each run. Its connection string is a CI secret,
so a run can migrate it, seed it and drive the real stack end to end. `claudes-playground` is not that
branch: it is for agents by hand, and it is not reset between runs.

Paying it off means:

- Create the branch, and give CI its url and permission to reset it.
- Backend tests whose session is a real one on that branch, so the keyset paging, the `lower(title)`
  index, `ON DELETE CASCADE`, `ILIKE`, and the sessions' `live()`, `sweep()` and `active` `EXISTS` are exercised. They sit beside the mocked tests rather than
  replacing them.
- An end-to-end job that runs both halves against it, beside the mocked specs rather than instead of
  them.
- Point the MCP at it when an agent needs to see real persistence.
