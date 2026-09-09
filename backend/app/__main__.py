"""Dev server. psycopg's async mode cannot use the ProactorEventLoop Windows defaults to, and the
policy has to be set before uvicorn starts a loop - too late to do it in app/main.py, which uvicorn
imports from inside one. Without this every database call fails on a perfectly good connection."""

import asyncio
import sys

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

import uvicorn  # noqa: E402


def main() -> None:
    uvicorn.run("app.main:app", host="127.0.0.1", port=8000, reload=True, proxy_headers=False)


if __name__ == "__main__":
    main()
