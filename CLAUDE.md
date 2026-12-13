# localhost0808

Monorepo. `frontend/` is a Vite + React + TypeScript SPA (react-router). `backend/` is a FastAPI
API (SQLAlchemy, Postgres on Neon, shared files on Cloudflare R2) managed by `uv`. `.gitignore` and `.editorconfig` live at the
repo root.

## Design

Always follow these skills when building or editing any UI:

- `.claude/skills/warm-mono-pallete` — color and type tokens (the only source for both).
- `.claude/skills/boxy-minimal-ui` — shape, structure, spacing, icons, states.

Tokens are declared once in `frontend/src/index.css` and reach Tailwind from there. Never hardcode
a hex value anywhere else — use the token, as a `var(--token)` or as the utility built on it.

Copy is lowercase and deadpan. A page states its fact and stops.

## Skills

Beyond the two design skills above, which ship in the repo, the README lists skills to install from
[skills.sh](https://www.skills.sh/). Load the matching one before working in its area, when it is
installed:

- **Backend**: `fastapi-templates`, `sqlalchemy-orm`, `backend-patterns`, and
  `python-performance-optimization` when something is slow.
- **Frontend**: `shadcn` for anything in `src/components/ui/`, `vercel-react-best-practices` for
  components and data fetching, and `frontend-design` and `ui-ux-pro-max` for layout and interaction.
- **Docs**: `documentation-writer`.

Where an installed skill disagrees with this file, the `docs/` structure documents, or the two design
skills, this repo wins. That covers palettes, rounding, shadows and component choice from the generic UI
skills, and folder layouts from the backend ones.

## Frontend structure

Read **`frontend/docs/structure.md`** before adding anything to `frontend/`. It defines the tree,
the one rule that places every file (anything used by a single page lives under that page, nested
pages included, and promotes when something outside that branch needs it), what `src/lib/` and
`src/auth/` are each allowed
to know, and how the app reaches the API. Do not add a top-level folder under `frontend/src/`
without updating that document.

Styling is Tailwind utilities and shadcn/ui components, not a stylesheet per page. Use the shadcn
component before writing a control of your own, and adapt its source in `src/components/ui/` to the
design skills instead of wrapping it. A page stylesheet is for what utilities cannot say.

## Backend structure

Read **`backend/docs/structure.md`** before adding anything to `backend/`. It defines the layers
(`routes` → `services` → `lib`/`models`, with `dto` and `utils` alongside), which folder a new file
belongs in, and how a resource is added. Do not add a top-level folder under `backend/app/` without
updating that document.

## The database

Postgres on Neon, in three branches:

- **`production`** — the live database behind `https://localhost0808.com`; only the `.env` on the vps
  points at it. Agents do not touch it in any way: no reads, no migrations, no resets, no branching
  operations, and no connection string for it in any local file. Schema reaches it only through a deploy,
  when the backend container migrates on start.
- **`main`** — a child of `production`, and the one the app develops against. `DATABASE_URL` is this.
- **`claudes-playground`** — another child of `production`, for agents. `DATABASE_URL_FOR_CLAUDE` in
  `backend/.env` is this. It can be reset to its parent whenever, so junk in it costs nothing.

Against `DATABASE_URL` an agent may **read and run migrations, and nothing else** — no seeding, no
fixture users, no end-to-end script that POSTs its way through an API. `main` is a shared working
database, and cleaning an agent's leftovers out of it by hand is the thing this rule exists to
prevent. Anything that writes rows goes to `claudes-playground`, pointed at by overriding the
variable for that one process, never by editing `.env`.

Shared files live in Cloudflare R2, in one bucket per environment. The production bucket is off limits in the
same way as the `production` branch: no reads, no writes, and none of its keys in any local file. The dev
bucket is the one `backend/.env` names, when it names one. How it all works is `backend/docs/shares.md`.

## Tests

The frontend has Playwright e2e tests in `frontend/tests/`, one spec per page, run with `pnpm test`
against a mocked api and no database (see `frontend/docs/structure.md`, Tests). A change to a page
changes its spec in the same commit. A change to a backend route or dto reruns `pnpm api:sync` in
`frontend/`, so the committed spec and the generated types move with it, and then fixes whatever `tsc`
flags in `src/` and `tests/`.

The backend has pytest tests in `backend/tests/`, one module per router, run with `uv run pytest` through
FastAPI's `TestClient` against a mocked session and no database (see `backend/docs/structure.md`, Tests).
A change to a route or service changes its module in the same commit. New coverage arrives as tests in the
repo, not as throwaway scripts.

To see a change in a browser, use the Playwright MCP from `.mcp.json` against a running `pnpm dev`. It
answers every `/api` call from the in-memory api in `frontend/tests/mcp/initPage.ts` and never reaches a
backend, so it is safe to click save. Signed in as the admin `ada` from the start; `gus` is a guest;
both log in with `password1!`.

Finish a change with `pnpm lint`, `pnpm build` and `pnpm test`, and `uv run pytest` in `backend/` when
the backend changed, then say plainly what has and has not been exercised. `checks.yml` runs the same
suites on every PR, ahead of the build. Nothing automated runs against a database yet. That debt is
`docs/code_debt/tests-need-a-database-branch.md`.

## Code debt

`docs/code_debt/` holds one file per shortcut taken on purpose: what the code does now, why it is not
the real thing yet, and what paying it off means. Delete the file in the change that pays it off.

## Decision records

An ADR is one file for one decision and the reasoning behind it — see
[adr.github.io](https://adr.github.io/) and its [practices](https://adr.github.io/ad-practices/).
They live in `docs/adr/` at the repo root, named `NNNN-title-with-dashes.md` after MADR's
convention.

Write one when the code cannot carry the reason and a comment is too small to hold it:

- The decision is architecturally significant: it shapes the structure, a dependency, the data
  model, or a security or performance property, and undoing it later would be expensive.
- The code deliberately breaks a rule this repo otherwise keeps, for a reason that is not visible
  in the diff. Four database calls in a row where one query or one `gather` would obviously do,
  because something real forbids the obvious version — that constraint is the ADR. The block then
  carries a one-line comment pointing at it, so a reviewer reads the reason instead of flagging
  the code.
- A plausible alternative was rejected and nobody would reconstruct why from the result.

Do not write one for a preference, a rename, a library chosen because it was the obvious one, or
any inconvenience a single comment already explains. A short decision log is the goal: every ADR
that has not earned its place makes the ones that did look less worth reading.

Follow MADR: title, status (`proposed`, `accepted`, `deprecated`, `superseded by ADR-NNNN`),
context and problem statement, considered options, decision outcome, consequences. Drop any
section the decision does not need and keep it as short as the decision allows.

An ADR is only worth having if it is still true. When a decision is reversed, superseded, or made
irrelevant, update or delete its ADR in the same piece of work that changed the code, never in a
follow-up. One that still explains why the code looks the way it does gets rewritten; one that
describes something no longer in the codebase gets deleted, along with the comments pointing at it.

## Conventions

- Layouts stay fluid down to 400px. Below that, pointer devices side-scroll (`min-width` in
  `index.css`, which dialogs hold too); touch viewports keep adapting.
- Indent with tabs, displayed as 4 spaces (`eslint.config.js` `@stylistic/indent`, `.editorconfig`).
- Keep `.tsx` files under 700 lines where possible. Past that, split the component — a page's
  extracted pieces go in `pages/PageName/components/`.
- Python is 4 spaces; everything else is tabs (`.editorconfig`).
- Prefer no comment. Write one only where the code cannot say it: a non-obvious constraint, a
  workaround, a reason this is not the obvious approach. Never restate what the line does.
- A comment is one line. It may be a long line. Do not wrap prose across several comment lines, and
  do not put a block comment above every function -- a docstring on a function that only calls
  another one is noise. The exception is a reason too important to lose and too small for a doc.
- No emojis, anywhere, ever -- code, comments, docs, commit messages.
- Commit in small, self-contained pieces, and prefer several commits over one large one: a schema
  change, the endpoints on top of it, and the UI that calls them are three commits, not one. Commit
  only when asked.
