"""add_selected_answers_to_tests

Revision ID: 0003_add_selected_answers
Revises: 0002_add_file_type
Create Date: 2026-12-11 23:12:00
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "0003_add_selected_answers"
down_revision: Union[str, Sequence[str], None] = "0002_add_file_type"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "mcq_tests",
        sa.Column("selected_answers_json", sa.Text(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("mcq_tests", "selected_answers_json")
