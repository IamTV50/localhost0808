"""From "here comes a file" to a link, and the owner's list of them."""

import asyncio
import secrets
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, not_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.dto.shares import ShareCreate
from app.lib import storage
from app.models import FileShare, ShareStatus, User
from app.services.shares.cleanup import cleanup_expired, discard, due
from app.services.shares.limits import MAX_FILENAME_LENGTH, PART_SIZE_BYTES, STORAGE_CAP_BYTES
from app.services.shares.reads import ShareNotFound, is_live, secret_for
from app.utils import filename
from app.utils.mime import sniff

# Any constant will do, as long as nothing else here takes an advisory lock by the same one.
QUOTA_LOCK = 8080_0081

# A part is held in memory whole, so this many times 32 MiB is the most uploads can take of a 2 GB box. The rest wait their turn.
_buffers = asyncio.Semaphore(4)


class StorageFull(Exception):
    pass


class AlreadyComplete(Exception):
    pass


class WrongPart(Exception):
    """A part number the file does not have, or a body that is not that part's length."""


class UploadMismatch(Exception):
    """What arrived is not the size that was announced. The upload is gone by the time this is raised."""


def part_count(size_bytes: int) -> int:
    return -(-size_bytes // PART_SIZE_BYTES)


def part_length(size_bytes: int, number: int) -> int:
    if not 1 <= number <= part_count(size_bytes):
        raise WrongPart("no such part")

    return min(PART_SIZE_BYTES, size_bytes - (number - 1) * PART_SIZE_BYTES)


def cap_bytes() -> int:
    return STORAGE_CAP_BYTES[get_settings().app_env]


async def used_bytes(session: AsyncSession) -> int:
    """What the page shows. Rows due for cleanup are left out, because the next upload frees them before it is measured."""
    total = await session.execute(
        select(func.coalesce(func.sum(FileShare.size_bytes), 0)).where(not_(due(datetime.now(UTC))))
    )

    return int(total.scalar_one())


async def start(session: AsyncSession, user: User, data: ShareCreate) -> FileShare:
    await cleanup_expired(session)

    # Held until the commit, so two uploads cannot both fit into the last free bytes.
    await session.execute(select(func.pg_advisory_xact_lock(QUOTA_LOCK)))
    # Every row counts here, unlike in `used_bytes`: one that cleanup could not delete still has its bytes in R2.
    stored = (await session.execute(select(func.coalesce(func.sum(FileShare.size_bytes), 0)))).scalar_one()

    if int(stored) + data.size_bytes > cap_bytes():
        raise StorageFull()

    share_id = uuid.uuid4()
    share = FileShare(
        id=share_id,
        public_id=secrets.token_urlsafe(16),
        owner_id=user.id,
        original_filename=filename.clean(data.filename, MAX_FILENAME_LENGTH),
        r2_key=f"shares/{share_id}",
        status=ShareStatus.PENDING,
        is_public=data.is_public,
        size_bytes=data.size_bytes,
        expiry_hours=data.expiry_hours,
    )
    share.upload_id = await storage.create_upload(share.r2_key, secret_for(share_id))
    session.add(share)
    await session.commit()

    return share


async def _own(session: AsyncSession, user: User, share_id: uuid.UUID, *, lock: bool = False) -> FileShare:
    """The user's share, in whatever state it is."""
    query = select(FileShare).where(FileShare.id == share_id, FileShare.owner_id == user.id)
    share = (await session.execute(query.with_for_update() if lock else query)).scalar_one_or_none()

    if share is None:
        raise ShareNotFound()

    return share


async def _collect(chunks: AsyncIterator[bytes], expected: int) -> bytes:
    body = bytearray()

    async for chunk in chunks:
        body += chunk

        if len(body) > expected:
            break

    if len(body) != expected:
        raise WrongPart(f"the part has to be exactly {expected} bytes")

    return bytes(body)


async def put_part(
    session: AsyncSession, user: User, share_id: uuid.UUID, number: int, length: int | None, chunks: AsyncIterator[bytes]
) -> None:
    share = await _own(session, user, share_id)

    if share.status != ShareStatus.PENDING or share.upload_id is None:
        raise AlreadyComplete()

    expected = part_length(share.size_bytes, number)

    # The header first, so a wrong part is refused before any of it is read.
    if length != expected:
        raise WrongPart(f"the part has to be exactly {expected} bytes")

    # Gives the connection back: on a slow line the body takes minutes, and an open transaction would hold it, and keep Neon awake, throughout.
    await session.commit()

    async with _buffers:
        body = await _collect(chunks, expected)

        try:
            await storage.upload_part(share.r2_key, share.upload_id, number, body, secret_for(share.id))
        except storage.ObjectMissing as exc:
            raise ShareNotFound() from exc

    if number == 1:
        # An UPDATE rather than the loaded row, which may have been deleted while the part was on its way.
        await session.execute(
            update(FileShare)
            .where(FileShare.id == share_id)
            .values(mime_type=sniff(body))
            .execution_options(synchronize_session=False)
        )
        await session.commit()


async def _assemble(share: FileShare, upload_id: str) -> bool:
    """Whether R2 now holds the whole file."""
    try:
        parts = await storage.list_parts(share.r2_key, upload_id)

        if sum(part.size for part in parts) != share.size_bytes:
            return False

        await storage.complete_upload(share.r2_key, upload_id, parts)
    except storage.ObjectMissing:
        # An earlier attempt may have got this far and lost its answer; the size below settles it.
        pass

    try:
        return await storage.size(share.r2_key, secret_for(share.id)) == share.size_bytes
    except storage.ObjectMissing:
        return False


async def complete(session: AsyncSession, user: User, share_id: uuid.UUID) -> FileShare:
    # Locked, so cleanup passes it by and a second complete waits for this one's answer.
    share = await _own(session, user, share_id, lock=True)

    # A retry whose first answer was lost gets the same one again.
    if share.upload_id is None:
        if not is_live(share, datetime.now(UTC)):
            raise ShareNotFound()

        return share

    if not await _assemble(share, share.upload_id):
        await discard(session, share)
        raise UploadMismatch()

    share.status = ShareStatus.READY
    share.upload_id = None
    share.expires_at = datetime.now(UTC) + timedelta(hours=share.expiry_hours)
    await session.commit()

    return share


async def list_for_user(session: AsyncSession, user: User) -> list[FileShare]:
    found = await session.execute(
        select(FileShare)
        .where(
            FileShare.owner_id == user.id,
            FileShare.status == ShareStatus.READY,
            FileShare.expires_at > datetime.now(UTC),
        )
        .order_by(FileShare.expires_at, FileShare.id)
    )

    return list(found.scalars().all())


async def remove(session: AsyncSession, user: User, share_id: uuid.UUID) -> None:
    """A finished share, or one still uploading, which is how an upload is cancelled."""
    await discard(session, await _own(session, user, share_id, lock=True))
