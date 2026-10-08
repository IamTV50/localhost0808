from enum import IntEnum

from sqlalchemy import Identity, SmallInteger, String
from sqlalchemy.orm import Mapped, mapped_column

from app.lib.db import Base


class RoleId(IntEnum):
    # The ids the seed migration's insert order hands out; roles only ever arrive by migration, so they match on every branch - see docs/adr/0006.
    ADMIN = 1
    GUEST = 2


class Role(Base):
    __tablename__ = "roles"

    id: Mapped[int] = mapped_column(SmallInteger, Identity(), primary_key=True)
    name: Mapped[str] = mapped_column(String(32), unique=True)
