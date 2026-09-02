import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

USERNAME_PATTERN = r"^[A-Za-z0-9_.-]+$"
PAGE_DEFAULT = 20
PAGE_MAX = 100


class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=64, pattern=USERNAME_PATTERN)
    password: str = Field(min_length=8, max_length=128)


class UsernameUpdate(BaseModel):
    username: str = Field(min_length=3, max_length=64, pattern=USERNAME_PATTERN)


class PasswordUpdate(BaseModel):
    current_password: str = Field(min_length=8, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class UserDelete(BaseModel):
    """One shape for a row and for a selection: the table's row menu is a selection of one."""

    ids: list[uuid.UUID] = Field(min_length=1)


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    username: str


class UserSummary(UserRead):
    """What the users table shows. `UserRead` stays the shape auth answers with."""

    date_created: datetime


class UserPage(BaseModel):
    """One page of the list. `next_cursor` is None exactly when this page is the last."""

    items: list[UserSummary]
    next_cursor: str | None = None
