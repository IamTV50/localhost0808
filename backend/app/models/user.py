import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, SmallInteger, String, Uuid, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.lib.db import Base
from app.models.role import Role, RoleId


class User(Base):
    __tablename__ = "users"

    # Ascending even though the list reads descending: postgres scans a btree backwards just as cheaply.
    __table_args__ = (Index("ix_users_recency", "date_created", "id"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    username: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    date_created: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    role_id: Mapped[int] = mapped_column(
        SmallInteger, ForeignKey("roles.id"), server_default=text(str(int(RoleId.GUEST)))
    )

    # Joined because an async session cannot lazy-load: every way a user is read arrives with its role already on it.
    role: Mapped[Role] = relationship(lazy="joined")
