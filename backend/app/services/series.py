import uuid

from sqlalchemy import select, tuple_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.dto.series import SeriesCreate, SeriesUpdate
from app.models import Series, User
from app.utils import cursor as cursor_codec


class SeriesNotFound(Exception):
    pass


class SeriesTitleTaken(Exception):
    pass


# Not a backslash: how one renders inside a SQL literal depends on a server setting, and a slash means nothing anywhere.
LIKE_ESCAPE = "/"


def _contains(query: str) -> str:
    """An ILIKE pattern matching `query` anywhere, with its own wildcards taken literally."""
    escaped = query.replace(LIKE_ESCAPE, LIKE_ESCAPE * 2).replace("%", f"{LIKE_ESCAPE}%").replace("_", f"{LIKE_ESCAPE}_")

    return f"%{escaped}%"


async def page_for_user(
    session: AsyncSession, user: User, limit: int, cursor: str | None, query: str | None
) -> tuple[list[Series], str | None]:
    """One page of the user's series, bookmarked first and then newest, and the cursor for the next one or None at the end."""
    statement = (
        select(Series)
        .where(Series.user_id == user.id)
        # id breaks ties so the order is total, which is what lets a single row name a position in it.
        .order_by(Series.bookmarked.desc(), Series.date_last_updated.desc(), Series.id.desc())
        # One more than asked for: whether another page exists is then known without a second count query.
        .limit(limit + 1)
    )

    if query:
        statement = statement.where(Series.title.ilike(_contains(query), escape=LIKE_ESCAPE))

    if cursor is not None:
        flag, moment, identifier = cursor_codec.decode_flagged(cursor)
        # Every key descends, so one tuple comparison is the whole "after this row".
        statement = statement.where(
            tuple_(Series.bookmarked, Series.date_last_updated, Series.id) < (flag, moment, identifier)
        )

    found = list((await session.execute(statement)).scalars().all())
    series = found[:limit]

    if len(found) <= limit:
        return series, None

    last = series[-1]

    return series, cursor_codec.encode_flagged(last.bookmarked, last.date_last_updated, last.id)


async def get_for_user(session: AsyncSession, user: User, series_id: uuid.UUID) -> Series:
    result = await session.execute(
        select(Series).where(Series.id == series_id, Series.user_id == user.id)
    )
    series = result.scalar_one_or_none()

    if series is None:
        raise SeriesNotFound(series_id)

    return series


async def _commit(session: AsyncSession, series: Series) -> Series:
    # Read before the commit: a rollback expires the row, and reloading it after would be a lazy load, which async cannot do.
    title = series.title

    # Caught rather than pre-checked: two saves of one title both pass a SELECT, only the unique index settles it.
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise SeriesTitleTaken(title) from exc

    await session.refresh(series)

    return series


async def create(session: AsyncSession, user: User, data: SeriesCreate) -> Series:
    series = Series(user_id=user.id, title=data.title, season=data.season, episode=data.episode)
    session.add(series)

    return await _commit(session, series)


async def update(session: AsyncSession, user: User, series_id: uuid.UUID, data: SeriesUpdate) -> Series:
    series = await get_for_user(session, user, series_id)

    # exclude_none as well as exclude_unset: every column is NOT NULL, so an explicit null is nothing to apply.
    for field, value in data.model_dump(exclude_unset=True, exclude_none=True).items():
        setattr(series, field, value)

    return await _commit(session, series)


async def delete(session: AsyncSession, user: User, series_id: uuid.UUID) -> None:
    series = await get_for_user(session, user, series_id)

    await session.delete(series)
    await session.commit()
