"""seed roles

Revision ID: 491851bfda27
Revises: de228926f5c8
Create Date: 2026-10-08 09:14:31.840575

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '491851bfda27'
down_revision: Union[str, Sequence[str], None] = 'de228926f5c8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # One insert, in this order: a fresh identity hands out ADMIN = 1 and GUEST = 2, which is what `RoleId` names.
    op.execute("INSERT INTO roles (name) VALUES ('ADMIN'), ('GUEST')")


def downgrade() -> None:
    op.execute("DELETE FROM roles WHERE name IN ('ADMIN', 'GUEST')")
