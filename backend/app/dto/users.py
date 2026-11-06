import uuid
from datetime import datetime
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from app.dto.fields import ResponseModel
from app.dto.roles import RoleRead

USERNAME_PATTERN = r"^[A-Za-z0-9_.-]+$"
PASSWORD_DIGITS = "0123456789"
PASSWORD_SPECIALS = "`,.!-#@><?:;*&$%_+=~^/\\|()[]{}'\""
PAGE_DEFAULT = 20
PAGE_MAX = 100


def _is_composed(value: str) -> str:
    if not any(character in PASSWORD_DIGITS for character in value):
        raise ValueError("password needs at least one number")
    if not any(character in PASSWORD_SPECIALS for character in value):
        raise ValueError("password needs at least one special character")

    return value


# Only a password being set has to be composed; one already in use predates the rule and is held to its length alone.
NewPassword = Annotated[str, Field(min_length=8, max_length=128), AfterValidator(_is_composed)]


class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=64, pattern=USERNAME_PATTERN)
    password: NewPassword
    # Left out means guest; the service owns which id that is.
    role_id: int | None = None


class RoleUpdate(BaseModel):
    role_id: int


class UsernameUpdate(BaseModel):
    username: str = Field(min_length=3, max_length=64, pattern=USERNAME_PATTERN)


class PasswordUpdate(BaseModel):
    current_password: str = Field(min_length=8, max_length=128)
    new_password: NewPassword


class PasswordReset(BaseModel):
    new_password: NewPassword


class UserDelete(BaseModel):
    """One shape for a row and for a selection: the table's row menu is a selection of one."""

    ids: list[uuid.UUID] = Field(min_length=1)


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    username: str
    role: RoleRead


class UserSummary(UserRead):
    """What the users table shows. `UserRead` stays the shape auth answers with."""

    date_created: datetime


class UserListItem(UserSummary):
    """A row of the users list, which alone says whether the user has a live session."""

    active: bool


class UserPage(ResponseModel):
    """One page of the list. `next_cursor` is None exactly when this page is the last."""

    items: list[UserListItem]
    next_cursor: str | None = None
