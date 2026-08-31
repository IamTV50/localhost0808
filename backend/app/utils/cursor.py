"""Opaque pagination cursors. The client only ever echoes one back, so the sort key stays ours to change."""

import base64
import binascii
import uuid
from datetime import datetime


class CursorError(Exception):
    """Absent, truncated, not base64, or not one of ours. One error so a caller cannot tell which."""


def encode(moment: datetime, identifier: uuid.UUID) -> str:
    raw = f"{moment.isoformat()}|{identifier}".encode("utf-8")

    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def decode(cursor: str) -> tuple[datetime, uuid.UUID]:
    padded = cursor + "=" * (-len(cursor) % 4)

    try:
        moment, separator, identifier = base64.urlsafe_b64decode(padded).decode("utf-8").partition("|")

        if not separator:
            raise ValueError("no separator")

        return datetime.fromisoformat(moment), uuid.UUID(identifier)
    except (binascii.Error, UnicodeDecodeError, ValueError) as exc:
        raise CursorError(str(exc)) from exc
