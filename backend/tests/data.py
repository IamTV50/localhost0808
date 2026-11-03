"""Rows of the app's models, and what the database answers with, for a test to arrange its mocked session."""

import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any
from unittest.mock import MagicMock

from pwdlib import PasswordHash
from sqlalchemy.exc import IntegrityError, OperationalError

from app.models import Note, Role, RoleId, Series, User

Rows = dict[tuple[type, Any], Any]
SignIn = Callable[[User], None]

PASSWORD = "password1!"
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


def result(*rows: object) -> MagicMock:
    """What `session.execute` hands back, read through `.scalars().all()` or `.scalar_one_or_none()`."""
    found = MagicMock()
    found.scalars.return_value.all.return_value = list(rows)
    found.scalar_one_or_none.return_value = rows[0] if rows else None

    return found


def taken() -> IntegrityError:
    """What a commit raises when a unique index refuses the row."""
    return IntegrityError("INSERT", {}, Exception("duplicate key value violates unique constraint"))


def dropped() -> OperationalError:
    """What a query raises when the database is unreachable."""
    return OperationalError("SELECT 1", {}, Exception("connection refused"))
