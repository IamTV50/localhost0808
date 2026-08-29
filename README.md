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
- todo -> much later

# setup instructions
- todo /frontend/README.md
- todo /backend/README.md
- todo

# todo ideas
- make the 404 page's `cd /` button dynamic: remember whether the route before the 404 was a
  signed-in one and send the visitor to `/home` or to `/` accordingly, instead of always `/home`
  and bouncing anonymous visitors through the login page.
