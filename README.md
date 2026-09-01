# localhost0808

You're not local anymore.

# how to run
- frontend localy:
    - `cd frontend`
    - `pnpm dev`
- backend locally:
    - `cd backend`
    - start venv with `.venv\Scripts\activate` (or `source .venv/bin/activate` on Linux/Unix) -> or not, maybe uv does it on its own `uv run fastapi dev`
    - todo
- for more see **/frontend/README.md** and **/backend/README.md**
## or run with docker
the whole stack, the way it is meant to be deployed: caddy serving the built spa and proxying `/api`
to the api container, with a cloudflare tunnel in front.

- `cp .env.template .env` and fill it in (neon url, jwt secret)
- `docker compose up -d backend frontend` -> http://localhost:8080
- migrations are their own step: `docker compose run --rm backend alembic upgrade head`

leave `TUNNEL_TOKEN` empty locally; add it and drop the service names to run the tunnel too.
see **/docs/deployment.md** for the deployed shape and everything still owed.

# setup instructions
- todo /frontend/README.md
- todo /backend/README.md
- todo

## skills to install:
if you install skills globally (recomended), you can see them with `npx skills list -g`

### local skills (no install needed):
- (UI/UX) boxy-minimal-ui
- (UI/UX) warm-mono-pallete

### from [skills.sh](https://www.skills.sh/)
- (BE) [backend-patterns](https://www.skills.sh/affaan-m/ecc/backend-patterns)
- (BE) [sqlalchemy-orm](https://www.skills.sh/bobmatnyc/claude-mpm-skills/sqlalchemy-orm)
- (BE) [fastapi-templates](https://www.skills.sh/wshobson/agents/fastapi-templates)
- (BE) [python-performance-optimization](https://www.skills.sh/wshobson/agents/python-performance-optimization)
- (FE) [vercel-react-best-practices](https://www.skills.sh/vercel-labs/agent-skills/vercel-react-best-practices)
- (FE) [frontend-design](https://www.skills.sh/anthropics/skills/frontend-design)
- (FE) [ui-ux-pro-max](https://www.skills.sh/nextlevelbuilder/ui-ux-pro-max-skill/ui-ux-pro-max)
- (FE) [shadcn](https://www.skills.sh/shadcn-ui/ui/shadcn)
- (docs) [documentation-writer](https://www.skills.sh/github/awesome-copilot/documentation-writer)
