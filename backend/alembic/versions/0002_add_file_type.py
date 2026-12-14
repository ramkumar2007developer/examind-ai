"""add_file_type_to_documents

Revision ID: 0002_add_file_type
Revises: 0001_initial_tables
Create Date: 2026-12-07 23:47:00
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "0002_add_file_type"
down_revision: Union[str, Sequence[str], None] = "0001_initial_tables"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "documents",
        sa.Column(
            "file_type",
            sa.String(length=16),
            nullable=False,
            server_default="pdf",
        ),
    )


def downgrade() -> None:
    op.drop_column("documents", "file_type")
