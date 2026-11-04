import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.dto.fields import TITLE_MAX, Count, ResponseModel, Title

PAGE_DEFAULT = 25
PAGE_MAX = 100
QUERY_MAX = TITLE_MAX


class SeriesCreate(BaseModel):
    title: Title
    season: Count = 1
    episode: Count = 1


class SeriesUpdate(BaseModel):
    title: Title | None = None
    season: Count | None = None
    episode: Count | None = None
    bookmarked: bool | None = None
    completed: bool | None = None


class SeriesRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    season: int
    episode: int
    bookmarked: bool
    completed: bool
    date_created: datetime
    date_last_updated: datetime


class SeriesPage(ResponseModel):
    """One page of the list. `next_cursor` is None exactly when this page is the last."""

    items: list[SeriesRead]
    next_cursor: str | None = None
