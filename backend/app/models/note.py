import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, String, Text, Uuid, false, func
from sqlalchemy.orm import Mapped, mapped_column

from app.lib.db import Base


class Note(Base):
    __tablename__ = "notes"

    # Ascending even though the list reads descending: postgres scans a btree backwards just as cheaply, and every column here sorts the same way.
    __table_args__ = (Index("ix_notes_user_id_recency", "user_id", "date_last_updated", "id"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"))
    date_created: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    date_last_updated: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    content: Mapped[str] = mapped_column(Text)
    title: Mapped[str] = mapped_column(String(200))
    favorite: Mapped[bool] = mapped_column(Boolean, server_default=false(), default=False)
