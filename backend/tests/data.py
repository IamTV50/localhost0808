"""Rows of the app's models, and what the database answers with, for a test to arrange its mocked session."""

import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any
from unittest.mock import MagicMock

from pwdlib import PasswordHash
from sqlalchemy.exc import IntegrityError, OperationalError

from app.config import get_settings
from app.models import FileShare, Note, Role, RoleId, Series, ShareStatus, User, UserSession
from app.utils.token import encode

Rows = dict[tuple[type, Any], Any]
SignIn = Callable[[User], UserSession]

PASSWORD = "password1!"
PNG = b"\x89PNG\r\n\x1a\n" + bytes(24)
PASSWORD_HASH = PasswordHash.recommended().hash(PASSWORD)


def roles() -> list[Role]:
    return [Role(id=RoleId.ADMIN, name="admin"), Role(id=RoleId.GUEST, name="guest")]


def user(role: Role, username: str, **fields: Any) -> User:
    return User(**{
        "id": uuid.uuid4(),
        "username": username,
        "password_hash": PASSWORD_HASH,
        "role_id": role.id,
        "role": role,
        "date_created": datetime.now(UTC),
    } | fields)


def user_session(owner: User, *, age: timedelta = timedelta(0), idle: timedelta = timedelta(0), **fields: Any) -> UserSession:
    """A session of `owner`, begun `age` ago and last used `idle` ago, live unless `fields` say otherwise."""
    now = datetime.now(UTC)
    remember = fields.get("remember", False)

    return UserSession(**{
        "id": uuid.uuid4(),
        "user_id": owner.id,
        "user": owner,
        "remember": remember,
        "user_agent": "Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0",
        "ip": "203.0.113.7",
        "date_created": now - age,
        "date_last_used": now - idle,
        "date_expires": now - age + (timedelta(days=30) if remember else timedelta(hours=12)),
        "is_expired": False,
        "date_expired": None,
        "date_revoked": None,
    } | fields)


def token(row: UserSession, typ: str, *, expires: timedelta = timedelta(minutes=5)) -> str:
    """A token signed like a real one, naming `row`, which expires `expires` from now."""
    now = datetime.now(UTC)
    settings = get_settings()
    claims = {
        "sub": str(row.user_id),
        "typ": typ,
        "sid": str(row.id),
        "jti": str(uuid.uuid4()),
        "iat": int(now.timestamp()),
        "exp": int((now + expires).timestamp()),
    }

    return encode(claims, settings.jwt_secret_token, settings.jwt_algorithm)


def note(owner: User, **fields: Any) -> Note:
    now = datetime.now(UTC)

    return Note(**{
        "id": uuid.uuid4(),
        "user_id": owner.id,
        "title": "groceries",
        "content": "- milk",
        "favorite": False,
        "date_created": now,
        "date_last_updated": now,
    } | fields)


def series(owner: User, **fields: Any) -> Series:
    now = datetime.now(UTC)

    return Series(**{
        "id": uuid.uuid4(),
        "user_id": owner.id,
        "title": "severance",
        "season": 1,
        "episode": 1,
        "bookmarked": False,
        "completed": False,
        "date_created": now,
        "date_last_updated": now,
    } | fields)


def share(owner: User | None, **fields: Any) -> FileShare:
    """A public png of `owner`'s with a day to go, unless `fields` say otherwise."""
    now = datetime.now(UTC)
    share_id = fields.get("id", uuid.uuid4())

    return FileShare(**{
        "id": share_id,
        "public_id": "a" * 22,
        "owner_id": None if owner is None else owner.id,
        "original_filename": "cat.png",
        "r2_key": f"shares/{share_id}",
        "upload_id": None,
        "status": ShareStatus.READY,
        "is_public": True,
        "size_bytes": len(PNG),
        "mime_type": "image/png",
        "expiry_hours": 24,
        "created_at": now,
        "expires_at": now + timedelta(hours=24),
    } | fields)


def pending(owner: User, **fields: Any) -> FileShare:
    """A share whose parts are still on their way."""
    return share(owner, **{"status": ShareStatus.PENDING, "upload_id": "upload", "mime_type": None, "expires_at": None} | fields)


def result(*rows: object) -> MagicMock:
    """What `session.execute` hands back, read through `.scalars().all()`, `.all()`, `.scalar_one()` or `.scalar_one_or_none()`."""
    found = MagicMock()
    found.scalars.return_value.all.return_value = list(rows)
    found.all.return_value = list(rows)
    found.scalar_one_or_none.return_value = rows[0] if rows else None
    found.scalar_one.return_value = rows[0] if rows else None

    return found


def taken() -> IntegrityError:
    """What a commit raises when a unique index refuses the row."""
    return IntegrityError("INSERT", {}, Exception("duplicate key value violates unique constraint"))


def dropped() -> OperationalError:
    """What a query raises when the database is unreachable."""
    return OperationalError("SELECT 1", {}, Exception("connection refused"))
