# 8. The api contract is generated from FastAPI's spec

## Status

accepted

## Context and problem statement

The frontend read every response into a type written by hand beside the page, and `apiFetch<T>` took that
`T` on trust: nothing checked it against the path, and request bodies had no type at all. A renamed field
in a backend dto broke the page at runtime and nowhere sooner. The e2e tests (ADR-0009) made it worse,
because a mock is a second hand-written copy of a response, free to drift from both.

FastAPI already states the whole surface as OpenAPI, and every route here declares a response dto, so that
spec is exact for every success body.

## Considered options

1. **Keep hand-written types**, and hope review catches drift.
2. **Generate types from the spec with `openapi-typescript`, call through `openapi-fetch`.**
3. **Generate a client and hooks** with orval, or `openapi-react-query` over TanStack Query.
4. **Generate in the Docker build** instead of committing the output.

## Decision outcome

Option 2. `uv run python -m app.openapi` writes `backend/openapi.json`, and `pnpm api:types` writes
`frontend/src/lib/apiSchema.ts` from it. `pnpm api:sync` runs both. Both files are committed. The
wire types in `src/types.ts` and the pages are aliases of the generated schemas, and `src/lib/api.ts`
is an `openapi-fetch` client, so path, params, body and response are all checked at every call site.
The test mocks are typed from the same file.

Option 3 was rejected because generated hooks bring a state library with them, and the app keeps its
own state: the Notes cache, the cached `/auth/me`. Adopting one is a separate decision, and it should
not slip in as a side effect of typing.

Option 4 was rejected because the frontend image is built from `frontend/` alone, so it never sees the
backend. Committing the spec also makes every api change show up as a diff of `openapi.json` in the PR
that makes it.

## Consequences

- A dto change is not finished until `pnpm api:sync` has run. `tsc` then names every call site and every
  mock that no longer fits.
- Every route declares the error statuses it raises (`responses=errors(...)`, `app/dto/errors.py`), so
  they are in the spec beside FastAPI's 422, all as `{detail}`. A route that raises a status it does not
  declare still works, but the frontend's mocks cannot answer with it. 500 is never declared.
- A response field with a default is only marked required when its dto inherits `ResponseModel`
  (`app/dto/fields.py`). Without that, pydantic lists it as optional even though it is always sent.
- The token is attached to every request when one is stored, public endpoints included. They ignore it.
