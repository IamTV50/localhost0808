"""Frees what is no longer reachable. Reads check the expiry themselves, so nothing here decides whether a link works."""

import logging
from datetime import UTC, datetime

from sqlalchemy import ColumnElement, and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.lib import storage
from app.models import FileShare, ShareStatus
from app.services.shares.limits import PENDING_UPLOAD_TTL

logger = logging.getLogger(__name__)


def due(at: datetime) -> ColumnElement[bool]:
    """Expired, abandoned halfway, or left behind by a deleted user."""
    return or_(
        FileShare.owner_id.is_(None),
        and_(FileShare.status == ShareStatus.READY, FileShare.expires_at <= at),
        and_(FileShare.status == ShareStatus.PENDING, FileShare.created_at <= at - PENDING_UPLOAD_TTL),
    )


async def discard(session: AsyncSession, share: FileShare) -> None:
    """The object before the row: the row is the only record that there is an object to delete."""
    if share.upload_id is not None:
        await storage.abort_upload(share.r2_key, share.upload_id)

    await storage.delete(share.r2_key)
    await session.delete(share)
    await session.commit()


async def cleanup_expired(session: AsyncSession) -> None:
    at = datetime.now(UTC)
    found = (await session.execute(select(FileShare.id).where(due(at)))).scalars().all()

    for share_id in found:
        # One locked row per transaction, so a second run, a delete and a completing upload leave each other's alone. Why not an advisory lock is docs/adr/0012.
        share = (
            await session.execute(
                select(FileShare).where(FileShare.id == share_id, due(at)).with_for_update(skip_locked=True)
            )
        ).scalar_one_or_none()

        if share is None:
            continue

        try:
            await discard(session, share)
        except storage.StorageError as exc:
            logger.warning("could not delete share %s, the next run retries it: %s", share_id, exc)
            # Lets go of the row. Not a rollback, which would expire the caller's objects too.
            await session.commit()
