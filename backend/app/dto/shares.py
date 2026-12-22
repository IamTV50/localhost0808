import uuid
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, Field

from app.services.shares.limits import EXPIRY_DEFAULT_HOURS, EXPIRY_MAX_HOURS, MAX_FILE_BYTES


class ShareConfig(BaseModel):
    """`available` is false on a deployment with no storage set up; the routes that need it then answer 503."""

    available: bool
    max_file_bytes: int
    part_size_bytes: int
    expiry_default_hours: int
    expiry_presets_hours: list[int]
    expiry_max_hours: int


class ShareCreate(BaseModel):
    # Longer than what is kept: the name is cut rather than refused, and this only bounds the request.
    filename: Annotated[str, Field(min_length=1, max_length=4096)]
    size_bytes: Annotated[int, Field(ge=1, le=MAX_FILE_BYTES)]
    expiry_hours: Annotated[int, Field(ge=1, le=EXPIRY_MAX_HOURS)] = EXPIRY_DEFAULT_HOURS
    is_public: bool = False


class ShareUpload(BaseModel):
    id: uuid.UUID
    part_size: int
    part_count: int


class ShareLink(BaseModel):
    """`url` is a path on this origin."""

    url: str
    expires_at: datetime


class ShareRead(BaseModel):
    id: uuid.UUID
    filename: str
    url: str
    is_public: bool
    size_bytes: int
    mime_type: str | None
    created_at: datetime
    expires_at: datetime


class ShareUsage(BaseModel):
    used_bytes: int
    max_bytes: int


class SharePreview(BaseModel):
    url: str
    filename: str
    size_bytes: int
    mime_type: str | None
    previewable: bool
    created_at: datetime
    expires_at: datetime
