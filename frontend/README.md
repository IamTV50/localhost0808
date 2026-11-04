# Frontend

The SPA: React 19 on Vite, routed by react-router, styled with Tailwind v4 and shadcn/ui. No state
library. It calls the api at a relative `/api` and holds no base URL of its own — the dev server's
proxy makes that true locally, and caddy makes it true in a container.

## Requirements

Node `^20.19.0 || >=22.12.0` and pnpm 10.15.1. `corepack enable` picks up the version pinned in
`package.json`; there is no `.nvmrc`, so the `engines` field is the only floor.

## Setup

```sh
pnpm install
pnpm dev                         # :5173
```

`pnpm dev` proxies `/api` to `http://127.0.0.1:8000`, so the api wants to be running beside it — see
[`../backend/README.md`](../backend/README.md). Only if it lives somewhere else do you need an env
file of your own: `cp .env.template .env` and set `VITE_DEV_API_TARGET`. A build never reads it.

## Scripts

| script | what it does |
| --- | --- |
| `pnpm dev` | vite dev server on :5173 |
| `pnpm build` | `tsc -b`, then `vite build` into `dist/` |
| `pnpm lint` | eslint over the package |
| `pnpm preview` | serve the built `dist/` |
| `pnpm test` | typecheck `tests/`, then run the playwright e2e tests against a mocked api |
| `pnpm test:ui` | the same tests in playwright's ui runner |
| `pnpm api:types` | regenerate `src/lib/apiSchema.ts` from `../backend/openapi.json` |
| `pnpm api:sync` | have the backend rewrite `openapi.json` first, then `api:types` |

`pnpm build` is also the typecheck for `src/`. The first `pnpm test` on a machine needs
`pnpm exec playwright install chromium`. A change finishes with `pnpm lint`, `pnpm build` and
`pnpm test`; how the tests and their mocks work is in [`docs/structure.md`](docs/structure.md#tests).

## Before adding a file

[`docs/structure.md`](docs/structure.md) is the one to read first. It defines the tree and the single
rule that places every file: anything used by one page lives under that page, and promotes when
something outside that branch needs it.

Anything visual follows the two skills in `.claude/skills/` — `boxy-minimal-ui` for shape, structure
and states, `warm-mono-pallete` for color and type. Tokens are declared once in `src/index.css` and
reach Tailwind from there; never write a hex value anywhere else. Reach for a shadcn component
before writing a control of your own, and adapt its source in `src/components/ui/` rather than
wrapping it.

Three decisions shape code you will run into:
[ADR-0001](../docs/adr/0001-hand-written-sidebar-nav.md), why the sidebar is hand-written;
[ADR-0002](../docs/adr/0002-notes-render-markdown-on-the-client.md), why the notes preview renders
markdown but never raw html; and
[ADR-0003](../docs/adr/0003-one-origin-behind-caddy.md), why there is no base URL and no CORS.
