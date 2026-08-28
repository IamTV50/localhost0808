# localhost0808

Monorepo. `frontend/` is a Vite + React + TypeScript SPA (react-router). `backend/` does not
exist yet — when it lands it is a Flask API (SQLAlchemy, Postgres on Neon) and it goes in
`backend/`. `.gitignore` lives at the repo root.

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
	components/                  shared: used by more than one page
	pages/
		PageName/PageName.tsx      the page component — always this path
		PageName/PageName.css      single stylesheet for the page
		PageName/styles/           only if the page needs more than one stylesheet
		PageName/components/       components used by this page only
```

Rules:

- A page's main component is always `pages/PageName/PageName.tsx`.
- A component used by exactly one page lives in `pages/PageName/components/`. The moment a second
  page uses it, move it to `src/components/`.
- One CSS file per page sits next to the page component; more than one goes in
  `pages/PageName/styles/`.

Current pages: `Home` (index route), `Login`, `NotFound` (catch-all).

## Conventions

- Indent with tabs, displayed as 4 spaces (`eslint.config.js` `@stylistic/indent`, `.editorconfig`).
- There is no backend yet: buttons either navigate or `console.log('todo: ...')`. Do not invent
  API calls or mock data layers.
