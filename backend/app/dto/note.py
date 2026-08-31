import uuid
from datetime import datetime
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

TITLE_MAX = 200
CONTENT_MAX_CHARS = 5_000_000
CONTENT_MAX_BYTES = 10 * 1024 * 1024
PAGE_DEFAULT = 25
PAGE_MAX = 100


def _has_alphanumeric(value: str) -> str:
    if not any(character.isalnum() for character in value):
        raise ValueError("title needs at least one alphanumeric character")

    return value


# Annotated rather than a shared validator, so `Title | None` applies the rules to the string and skips the None.
Title = Annotated[str, Field(min_length=1, max_length=TITLE_MAX), AfterValidator(_has_alphanumeric)]


class NoteCreate(BaseModel):
    title: Title
    # `content` is deliberately unconstrained here and checked in the route: see routes/note.py.
    content: str


class NoteUpdate(BaseModel):
    title: Title | None = None
    content: str | None = None


class NoteSummary(BaseModel):
    """What the grid needs. Deliberately without `content`, which can be 5 000 000 characters."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    date_created: datetime
    date_last_updated: datetime
    favorite: bool


class NoteRead(NoteSummary):
    content: str


class NotePage(BaseModel):
    """One page of the list. `next_cursor` is None exactly when this page is the last."""

    items: list[NoteSummary]
    next_cursor: str | None = None
