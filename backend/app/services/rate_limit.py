"""In-process counters, so they are only right while uvicorn runs one worker. See docs/adr/0007-login-is-rate-limited-in-process.md."""

import math
import time

from limits import RateLimitItem, parse_many
from limits.aio.storage import MemoryStorage
from limits.aio.strategies import MovingWindowRateLimiter

LOGIN = parse_many("5/minute;30/hour")

_limiter = MovingWindowRateLimiter(MemoryStorage())


class RateLimited(Exception):
    def __init__(self, retry_after: int) -> None:
        super().__init__(retry_after)
        self.retry_after = retry_after


async def hit(limits: list[RateLimitItem], *identifiers: str) -> None:
    """Counts one request against every limit in turn, and raises with the seconds until the first full one frees a slot."""
    for limit in limits:
        if not await _limiter.hit(limit, *identifiers):
            stats = await _limiter.get_window_stats(limit, *identifiers)
            raise RateLimited(max(1, math.ceil(stats.reset_time - time.time())))
