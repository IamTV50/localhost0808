# Frontend structure

Vite + React + TypeScript, routed by react-router, installed with pnpm. No state library, no CSS
framework, no component library beyond `lucide-react` for icons.

```
frontend/
	index.html                   the only html file; vite injects the bundle
	vite.config.ts               dev server, and the `/api` proxy to the backend
	eslint.config.js             flat config; `@stylistic/indent` enforces tabs
	tsconfig.json                project references only, no options of its own
	tsconfig.app.json            compiler options for `src/`
	tsconfig.node.json           compiler options for the config files themselves
	package.json                 pnpm owns it; `pnpm-lock.yaml` is committed
	public/                      copied to the root of the build, never imported
	dist/                        build output, not committed
	docs/                        this file and anything else explaining the frontend
		structure.md             you are here
	src/
		main.tsx                 the route table, and the only place a route is declared
		index.css                tokens + base only
		types.ts                 shared types
		assets/                  images and svgs imported by code; `public/` ships as-is
		components/              shared: used by more than one page
		lib/                     talks to the outside — api client, token storage
		auth/                    auth context, hook, and route guard
		pages/
			PageName/PageName.tsx      the page component — always this path
			PageName/PageName.css      single stylesheet for the page
			PageName/types.ts          types used by this page only
			PageName/styles/           only if the page needs more than one stylesheet
			PageName/components/       components used by this page only
```

## Where a file goes

Everything used by exactly one page lives under that page. The moment a second page needs it, it
moves up to `src/`. That one rule decides components, stylesheets and types alike.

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
  `index.ts` that re-exports — the same escalation as `PageName/styles/`, and the same one the
  backend uses when a module becomes a package.

## lib and auth

- `src/lib/` is for code that reaches outside the app — same meaning the backend gives the name.
  Every network call goes through `lib/api.ts`; no component calls `fetch` itself.
- `src/auth/` is the only place that knows a user can be signed in. `RequireAuth` is a route guard
  for UX only — access is decided by the backend, and a page that needs protecting needs a
  protected endpoint behind it.
- The split between them is who decides what: `lib/api.ts` knows that a 401 kills the stored token,
  `auth/` knows what losing that token means for what the user sees.

## Current pages

`Index` (index route), `Login`, `Home` and `ProtectedTest` (both behind `RequireAuth`), `NotFound`
(catch-all). `Home` is where a signed-in visitor lands: logging in goes there, and so does the 404
page's way out.

## Talking to the backend

The API is reached at a relative `/api` path; `vite.config.ts` proxies that to the backend on
:8000 in dev, so there is no base URL and no CORS setup. Endpoints are listed in
`backend/docs/structure.md`; how the token works is in `backend/docs/auth.md`.
