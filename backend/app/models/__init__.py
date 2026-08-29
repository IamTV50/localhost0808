"""Every model must be imported here: this is what fills `Base.metadata`, which is what alembic reads."""

from app.models.user import User

__all__ = ["User"]
