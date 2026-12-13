"""What runs beside the requests: the storage client, and the sweep of dead shares."""

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI

from app.config import get_settings
from app.lib import storage
from app.lib.db import session_factory
from app.services.shares.cleanup import cleanup_expired
from app.services.shares.limits import CLEANUP_SWEEP_INTERVAL

logger = logging.getLogger(__name__)


async def clean_up_shares() -> None:
    """On a session of its own, so it also runs after an answer has been sent. Never raises: what it missed, the next run finds."""
    try:
        async with session_factory() as session:
            await cleanup_expired(session)
    except Exception:
        logger.exception("cleaning up shares failed")


async def sweep_shares() -> None:
    while True:
        await clean_up_shares()
        await asyncio.sleep(CLEANUP_SWEEP_INTERVAL.total_seconds())


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    missing = get_settings().missing_sharing_keys

    if missing:
        logger.warning("file sharing is off, not set: %s", ", ".join(missing))
        yield

        return

    async with storage.connection():
        sweep = asyncio.create_task(sweep_shares())

        try:
            yield
        finally:
            sweep.cancel()

            with suppress(asyncio.CancelledError):
                await sweep
