"""Who may read a share, and as what."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import ColumnElement, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.lib import storage
from app.models import FileShare, ShareStatus, User
from app.services.shares.limits import PREVIEW_TOKEN_TTL
from app.utils import filename
from app.utils.hkdf import derive_key
from app.utils.mime import EXTENSIONS
from app.utils.token import TokenError, decode, encode

PREVIEW_AUDIENCE = "share-preview"
DOWNLOAD_TYPE = "application/octet-stream"


class ShareNotFound(Exception):
    """Missing, pending, expired, private or somebody else's. One error, so no caller can leak which."""


def secret_for(share_id: uuid.UUID) -> bytes:
    """The file's own key. Derived on every use and stored nowhere, so neither the database nor R2 can open a file alone."""
    master = get_settings().share_master_key

    if master is None:
        raise RuntimeError("file sharing is off")

    return derive_key(master, f"file-share:{share_id}".encode())


def is_live(share: FileShare, at: datetime) -> bool:
    return (
        share.status == ShareStatus.READY
        and share.owner_id is not None
        and share.expires_at is not None
        and share.expires_at > at
    )


def path_of(share: FileShare) -> str:
    """A path and not a url: nothing here knows the host it is served from. A private one is a page of the frontend, because opening a link sends no bearer and only a page can. The extension is only for fetchers that guess the type by it."""
    if not share.is_public:
        return f"/f-private/{share.id}"

    extension = EXTENSIONS.get(share.mime_type or "") or filename.extension(share.original_filename)

    return f"/f/{share.public_id}" + (f".{extension}" if extension else "")


def is_inline(share: FileShare) -> bool:
    """`sniff` only names types that are safe to render on this origin. svg and html are not among them, because they run scripts."""
    return share.mime_type in EXTENSIONS


def content_type(share: FileShare) -> str:
    return share.mime_type if share.mime_type is not None and is_inline(share) else DOWNLOAD_TYPE


async def _live(session: AsyncSession, *conditions: ColumnElement[bool]) -> FileShare:
    if not get_settings().sharing_enabled:
        raise ShareNotFound()

    share = (await session.execute(select(FileShare).where(*conditions))).scalar_one_or_none()

    if share is None or not is_live(share, datetime.now(UTC)):
        raise ShareNotFound()

    return share


async def public(session: AsyncSession, name: str) -> FileShare:
    """`name` is the public id and, optionally, an extension, which is ignored."""
    share = await _live(session, FileShare.public_id == name.split(".", 1)[0])

    if not share.is_public:
        raise ShareNotFound()

    return share


async def owned(session: AsyncSession, user: User, share_id: uuid.UUID) -> FileShare:
    return await _live(session, FileShare.id == share_id, FileShare.owner_id == user.id)


def preview_token(share: FileShare) -> str:
    """`aud` is what keeps it apart from a login token: each decoder refuses the other's."""
    settings = get_settings()
    claims = {
        "aud": PREVIEW_AUDIENCE,
        "sub": str(share.id),
        "uid": str(share.owner_id),
        "exp": int((datetime.now(UTC) + PREVIEW_TOKEN_TTL).timestamp()),
    }

    return encode(claims, settings.jwt_secret_token, settings.jwt_algorithm)


async def previewed(session: AsyncSession, share_id: uuid.UUID, token: str) -> FileShare:
    settings = get_settings()

    try:
        claims = decode(token, settings.jwt_secret_token, settings.jwt_algorithm, audience=PREVIEW_AUDIENCE)
    except TokenError as exc:
        raise ShareNotFound() from exc

    if claims.get("sub") != str(share_id):
        raise ShareNotFound()

    share = await _live(session, FileShare.id == share_id)

    if claims.get("uid") != str(share.owner_id):
        raise ShareNotFound()

    return share


async def content(share: FileShare) -> storage.Download:
    try:
        return await storage.read(share.r2_key, secret_for(share.id))
    except storage.ObjectMissing as exc:
        raise ShareNotFound() from exc
