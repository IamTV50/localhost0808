import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    Uuid,
    false,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.lib.db import Base


class Series(Base):
    __tablename__ = "series"

    __table_args__ = (
        # Ascending even though the list reads descending: postgres scans a btree backwards just as cheaply, and every column here sorts the same way.
        Index("ix_series_user_id_order", "user_id", "bookmarked", "date_last_updated", "id"),
        Index("uq_series_user_id_title", "user_id", text("lower(title)"), unique=True),
        CheckConstraint("season >= 1", name="ck_series_season_positive"),
        CheckConstraint("episode >= 1", name="ck_series_episode_positive"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"))
    date_created: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    date_last_updated: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    title: Mapped[str] = mapped_column(String(200))
    season: Mapped[int] = mapped_column(SmallInteger, server_default=text("1"), default=1)
    episode: Mapped[int] = mapped_column(SmallInteger, server_default=text("1"), default=1)
    bookmarked: Mapped[bool] = mapped_column(Boolean, server_default=false(), default=False)
    completed: Mapped[bool] = mapped_column(Boolean, server_default=false(), default=False)
