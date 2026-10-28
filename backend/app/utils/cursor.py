"""Opaque pagination cursors. The client only ever echoes one back, so the sort key stays ours to change."""

import base64
import binascii
import uuid
from datetime import datetime


class CursorError(Exception):
    """Absent, truncated, not base64, or not one of ours. One error so a caller cannot tell which."""


def _pack(*parts: str) -> str:
    raw = "|".join(parts).encode("utf-8")

    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _unpack(cursor: str, count: int) -> list[str]:
    padded = cursor + "=" * (-len(cursor) % 4)

    try:
        parts = base64.urlsafe_b64decode(padded).decode("utf-8").split("|")
    except (binascii.Error, UnicodeDecodeError, ValueError) as exc:
        raise CursorError(str(exc)) from exc

    if len(parts) != count:
        raise CursorError(f"expected {count} parts, got {len(parts)}")

    return parts


def _key(moment: str, identifier: str) -> tuple[datetime, uuid.UUID]:
    try:
        return datetime.fromisoformat(moment), uuid.UUID(identifier)
    except ValueError as exc:
        raise CursorError(str(exc)) from exc


def encode(moment: datetime, identifier: uuid.UUID) -> str:
    return _pack(moment.isoformat(), str(identifier))


def decode(cursor: str) -> tuple[datetime, uuid.UUID]:
    return _key(*_unpack(cursor, 2))


def encode_flagged(flag: bool, moment: datetime, identifier: uuid.UUID) -> str:
    """For a list that sorts on a boolean ahead of the moment, as series pin the bookmarked ones on top."""
    return _pack("1" if flag else "0", moment.isoformat(), str(identifier))


def decode_flagged(cursor: str) -> tuple[bool, datetime, uuid.UUID]:
    flag, moment, identifier = _unpack(cursor, 3)

    if flag not in ("0", "1"):
        raise CursorError("flag is not 0 or 1")

    return flag == "1", *_key(moment, identifier)
