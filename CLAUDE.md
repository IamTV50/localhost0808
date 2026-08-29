# localhost0808

Monorepo. `frontend/` is a Vite + React + TypeScript SPA (react-router). `backend/` is a FastAPI
API (SQLAlchemy, Postgres on Neon) managed by `uv`. `.gitignore` and `.editorconfig` live at the
repo root.

## Design

Always follow these skills when building or editing any UI:

- `.claude/skills/warm-mono-pallete` — color and type tokens (the only source for both).
- `.claude/skills/boxy-minimal-ui` — shape, structure, spacing, icons, states.

Tokens are declared once in `frontend/src/index.css`. Never hardcode a hex value in a page or
component stylesheet — use the `var(--token)` names.

Copy is lowercase and deadpan. A page states its fact and stops.

## Frontend structure

```
frontend/src/
	main.tsx                     routes
	index.css                    tokens + base only
	types.ts                     shared types
	components/                  shared: used by more than one page
	lib/                         talks to the outside — api client, token storage
	auth/                        auth context, hook, and route guard
	pages/
		PageName/PageName.tsx      the page component — always this path
		PageName/PageName.css      single stylesheet for the page
		PageName/types.ts          types used by this page only
		PageName/styles/           only if the page needs more than one stylesheet
		PageName/components/       components used by this page only
```

Rules:

- A page's main component is always `pages/PageName/PageName.tsx`.
- A component used by exactly one page lives in `pages/PageName/components/`. The moment a second
  page uses it, move it to `src/components/`.
- One CSS file per page sits next to the page component; more than one goes in
  `pages/PageName/styles/`.
- Types are scoped exactly like components: shared ones in `src/types.ts`, single-page ones in
  `pages/PageName/types.ts`. Keep them out of the `.tsx` file — including component prop types —
  and import them where they are used. A type promotes to `src/types.ts` the moment a second page
  needs it.
- One `types.ts` per scope until it outgrows itself; then it becomes a `types/` folder with an
  `index.ts` that re-exports — the same escalation as `PageName/styles/`.
- `src/lib/` is for code that reaches outside the app — same meaning the backend gives the name.
  Every network call goes through `lib/api.ts`; no component calls `fetch` itself.
- `src/auth/` is the only place that knows a user can be signed in. `RequireAuth` is a route guard
  for UX only — access is decided by the backend, and a page that needs protecting needs a
  protected endpoint behind it.

Current pages: `Index` (index route), `Login`, `Home` and `ProtectedTest` (both behind
`RequireAuth`), `NotFound` (catch-all). `Home` is where a signed-in visitor lands: logging in
goes there, and so does the 404 page's way out.

The API is reached at a relative `/api` path; `vite.config.ts` proxies that to the backend on
:8000 in dev, so there is no base URL or CORS setup.

## Backend structure

Read **`backend/docs/structure.md`** before adding anything to `backend/`. It defines the layers
(`routes` → `services` → `lib`/`models`, with `dto` and `utils` alongside), which folder a new file
belongs in, and how a resource is added. Do not add a top-level folder under `backend/app/` without
updating that document.

## Conventions

- Layouts stay fluid down to 400px. Below that, pointer devices side-scroll (`min-width` in
  `index.css`); touch viewports keep adapting.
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
