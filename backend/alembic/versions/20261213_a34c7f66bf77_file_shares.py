"""file shares

Revision ID: a34c7f66bf77
Revises: 4d4433da05d2
Create Date: 2026-12-13 09:19:38.322819

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a34c7f66bf77'
down_revision: Union[str, Sequence[str], None] = '4d4433da05d2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('file_shares',
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('public_id', sa.String(length=32), nullable=False),
    sa.Column('owner_id', sa.Uuid(), nullable=True),
    sa.Column('original_filename', sa.String(length=255), nullable=False),
    sa.Column('r2_key', sa.String(length=64), nullable=False),
    sa.Column('upload_id', sa.Text(), nullable=True),
    sa.Column('status', sa.String(length=16), nullable=False),
    sa.Column('is_public', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('size_bytes', sa.BigInteger(), nullable=False),
    sa.Column('mime_type', sa.String(length=64), nullable=True),
    sa.Column('expiry_hours', sa.SmallInteger(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('expires_at', sa.DateTime(timezone=True), nullable=True),
    sa.CheckConstraint("status IN ('pending', 'ready')", name='ck_file_shares_status'),
    sa.CheckConstraint("status <> 'ready' OR expires_at IS NOT NULL", name='ck_file_shares_ready_expires'),
    sa.ForeignKeyConstraint(['owner_id'], ['users.id'], ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('public_id')
    )
    op.create_index('ix_file_shares_expires_at', 'file_shares', ['expires_at'], unique=False)
    op.create_index('ix_file_shares_owner_id', 'file_shares', ['owner_id'], unique=False)


def downgrade() -> None:
    op.drop_index('ix_file_shares_owner_id', table_name='file_shares')
    op.drop_index('ix_file_shares_expires_at', table_name='file_shares')
    op.drop_table('file_shares')
