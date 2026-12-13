"""Every model must be imported here: this is what fills `Base.metadata`, which is what alembic reads."""

from app.models.file_share import FileShare, ShareStatus
from app.models.note import Note
from app.models.role import Role, RoleId
from app.models.series import Series
from app.models.session import UserSession
from app.models.user import User

__all__ = ["FileShare", "Note", "Role", "RoleId", "Series", "ShareStatus", "User", "UserSession"]
