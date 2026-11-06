import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, String, Uuid, false, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.lib.db import Base
from app.models.user import User


class UserSession(Base):
    """One login. Never deleted: an ended session is flagged, so the table is also the record of who signed in when - see docs/adr/0011."""

    __tablename__ = "sessions"

    # Every read of live sessions is per user and filters on the flag, so only rows still in play are indexed.
    __table_args__ = (Index("ix_sessions_user_id_live", "user_id", postgresql_where=text("NOT is_expired")),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"))
    remember: Mapped[bool] = mapped_column(Boolean, server_default=false(), default=False)
    user_agent: Mapped[str | None] = mapped_column(String(512))
    ip: Mapped[str | None] = mapped_column(String(45))
    date_created: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    date_last_used: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # The hard deadline, fixed at login: 12 hours, or 30 days when remembered.
    date_expires: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    is_expired: Mapped[bool] = mapped_column(Boolean, server_default=false(), default=False)
    date_expired: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Null for a session that only lapsed; set, with `date_expired`, for one that was ended on purpose.
    date_revoked: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    # Joined because every request loads a session to authenticate, and its user (with the user's own joined role) comes in the same query.
    user: Mapped[User] = relationship(lazy="joined")
