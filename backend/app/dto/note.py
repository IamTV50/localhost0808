import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.dto.fields import ResponseModel, Title

CONTENT_MAX_CHARS = 5_000_000
CONTENT_MAX_BYTES = 10 * 1024 * 1024
PAGE_DEFAULT = 25
PAGE_MAX = 100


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


class NotePage(ResponseModel):
    """One page of the list. `next_cursor` is None exactly when this page is the last."""

    items: list[NoteSummary]
    next_cursor: str | None = None
