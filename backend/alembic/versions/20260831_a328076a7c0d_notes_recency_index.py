"""notes recency index

Revision ID: a328076a7c0d
Revises: 8e854b6f49ba
Create Date: 2026-08-31 08:42:01.923423

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a328076a7c0d'
down_revision: Union[str, Sequence[str], None] = '8e854b6f49ba'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_index(op.f('ix_notes_user_id'), table_name='notes')
    op.create_index('ix_notes_user_id_recency', 'notes', ['user_id', 'date_last_updated', 'id'], unique=False)


def downgrade() -> None:
    op.drop_index('ix_notes_user_id_recency', table_name='notes')
    op.create_index(op.f('ix_notes_user_id'), 'notes', ['user_id'], unique=False)
