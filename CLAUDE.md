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

Current pages: `Home` (index route), `Login`, `NotFound` (catch-all).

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
- The frontend has no endpoints to call yet: buttons either navigate or `console.log('todo: ...')`.
  Do not invent API calls or mock data layers.
