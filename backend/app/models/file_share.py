import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import BigInteger, Boolean, CheckConstraint, DateTime, ForeignKey, Index, SmallInteger, String, Text, Uuid, false, func
from sqlalchemy.orm import Mapped, mapped_column

from app.lib.db import Base


class ShareStatus(StrEnum):
    PENDING = "pending"
    READY = "ready"


class FileShare(Base):
    """One uploaded file. Its encryption key is derived from `id` and never stored - see docs/shares.md."""

    __tablename__ = "file_shares"

    __table_args__ = (
        Index("ix_file_shares_owner_id", "owner_id"),
        Index("ix_file_shares_expires_at", "expires_at"),
        CheckConstraint("status IN ('pending', 'ready')", name="ck_file_shares_status"),
        CheckConstraint("status <> 'ready' OR expires_at IS NOT NULL", name="ck_file_shares_ready_expires"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    public_id: Mapped[str] = mapped_column(String(32), unique=True)
    # SET NULL where every other table cascades: the row is what says there is an object to delete, so it has to outlive its user until cleanup.
    owner_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))
    original_filename: Mapped[str] = mapped_column(String(255))
    r2_key: Mapped[str] = mapped_column(String(64))
    upload_id: Mapped[str | None] = mapped_column(Text)
    # A plain string with its own check: the constraint sqlalchemy's Enum makes is one autogenerate keeps asking to drop.
    status: Mapped[str] = mapped_column(String(16), default=ShareStatus.PENDING)
    is_public: Mapped[bool] = mapped_column(Boolean, server_default=false(), default=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger)
    # Null for anything outside the types that are served inline.
    mime_type: Mapped[str | None] = mapped_column(String(64))
    expiry_hours: Mapped[int] = mapped_column(SmallInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Set when the upload completes: the clock starts then, not when it began.
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
