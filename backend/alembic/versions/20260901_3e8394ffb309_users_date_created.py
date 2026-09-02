"""users date created

Revision ID: 3e8394ffb309
Revises: a328076a7c0d
Create Date: 2026-09-01 15:55:32.400297

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '3e8394ffb309'
down_revision: Union[str, Sequence[str], None] = 'a328076a7c0d'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Users that predate the column take the moment of the migration; nothing recorded when they were really made.
    op.add_column('users', sa.Column('date_created', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False))
    op.create_index('ix_users_recency', 'users', ['date_created', 'id'], unique=False)


def downgrade() -> None:
    op.drop_index('ix_users_recency', table_name='users')
    op.drop_column('users', 'date_created')
