"""Sessions are rows that end but stay: an ended one is flagged, never deleted. See docs/auth.md and docs/adr/0011."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import ColumnElement, and_, case, func, not_, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import User, UserSession

# Re-armed by every refresh, so an hour without a request ends a session that is not remembered.
IDLE_TIMEOUT = timedelta(minutes=60)
SESSION_MAX_AGE = timedelta(hours=12)
# Remembered sessions have no idle timeout: an hour of quiet would undo the remembering.
REMEMBER_MAX_AGE = timedelta(days=30)
# How stale `date_last_used` may get before a request writes it again: a write a minute at most, rather than one per request.
TOUCH_INTERVAL = timedelta(minutes=1)

USER_AGENT_MAX = 512


def now() -> datetime:
    return datetime.now(UTC)


def live(at: datetime) -> ColumnElement[bool]:
    """The flag alone is never trusted: nothing marks a lapsed row the moment it lapses, so every read also checks the deadlines."""
    return and_(
        not_(UserSession.is_expired),
        UserSession.date_expires > at,
        or_(UserSession.remember, UserSession.date_last_used > at - IDLE_TIMEOUT),
    )


def deadline(row: UserSession) -> datetime:
    """When the row lapses if nothing touches it again."""
    if row.remember:
        return row.date_expires

    return min(row.date_expires, row.date_last_used + IDLE_TIMEOUT)


def is_live(row: UserSession, at: datetime) -> bool:
    return not row.is_expired and at < deadline(row)


async def touch(session: AsyncSession, row: UserSession, at: datetime) -> None:
    """Any authenticated request counts as use, so the idle timeout runs from the last request, not the last refresh."""
    if at - row.date_last_used < TOUCH_INTERVAL:
        return

    row.date_last_used = at
    await session.commit()


def end(row: UserSession, at: datetime, *, revoked: bool) -> None:
    """A lapse is dated when it happened, not when it was noticed; a revocation is dated now."""
    row.is_expired = True
    row.date_expired = at if revoked else min(at, deadline(row))
    row.date_revoked = at if revoked else None


async def sweep(session: AsyncSession, at: datetime) -> None:
    """Flags every row that has lapsed but is not yet marked. Run on login and refresh, which write anyway, so no scheduler is needed."""
    lapsed_at = case(
        (UserSession.remember, UserSession.date_expires),
        else_=func.least(UserSession.date_expires, UserSession.date_last_used + IDLE_TIMEOUT),
    )

    await session.execute(
        update(UserSession)
        .where(not_(UserSession.is_expired), not_(live(at)))
        .values(is_expired=True, date_expired=lapsed_at)
        .execution_options(synchronize_session=False)
    )


async def start(
    session: AsyncSession, user: User, *, remember: bool, user_agent: str | None, ip: str | None
) -> UserSession:
    at = now()
    row = UserSession(
        id=uuid.uuid4(),
        user_id=user.id,
        user=user,
        remember=remember,
        user_agent=None if user_agent is None else user_agent[:USER_AGENT_MAX],
        ip=ip,
        date_created=at,
        date_last_used=at,
        date_expires=at + (REMEMBER_MAX_AGE if remember else SESSION_MAX_AGE),
        is_expired=False,
    )
    session.add(row)

    await sweep(session, at)
    await session.commit()

    return row


async def get(session: AsyncSession, session_id: uuid.UUID) -> UserSession | None:
    return await session.get(UserSession, session_id)


async def list_live(session: AsyncSession, user_id: uuid.UUID) -> list[UserSession]:
    result = await session.execute(
        select(UserSession)
        .where(UserSession.user_id == user_id, live(now()))
        .order_by(UserSession.date_last_used.desc(), UserSession.id.desc())
    )

    return list(result.scalars().all())


async def revoke(session: AsyncSession, row: UserSession) -> None:
    end(row, now(), revoked=True)
    await session.commit()


async def revoke_all(session: AsyncSession, user_id: uuid.UUID, *, keep: uuid.UUID | None = None) -> None:
    """Every live session of the user, bar `keep`. Does not commit, so a password change and the sessions it ends land together."""
    at = now()
    query = update(UserSession).where(UserSession.user_id == user_id, live(at))

    if keep is not None:
        query = query.where(UserSession.id != keep)

    await session.execute(
        query.values(is_expired=True, date_expired=at, date_revoked=at).execution_options(synchronize_session=False)
    )


def active(at: datetime) -> ColumnElement[bool]:
    """Whether the user in the surrounding query has a live session, for the users list."""
    return (
        select(UserSession.id)
        .where(UserSession.user_id == User.id, live(at))
        .exists()
        .label("active")
    )
