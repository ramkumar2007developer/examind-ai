"""add revision_tasks and revision_history tables

Revision ID: 0006_add_revision_tables
Revises: 0005_add_exam_updates_tables
Create Date: 2026-12-14 22:00:00.000000
"""

from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "0006_add_revision_tables"
down_revision: Union[str, Sequence[str], None] = "0005_add_exam_updates_tables"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "revision_tasks",
        sa.Column("task_id", sa.String(length=64), nullable=False),
        sa.Column("document_id", sa.String(length=64), nullable=True),
        sa.Column("topic", sa.String(length=255), nullable=False),
        sa.Column("priority", sa.String(length=16), nullable=False, server_default="Medium"),
        sa.Column("scheduled_date", sa.String(length=16), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="pending"),
        sa.Column("reason", sa.Text(), nullable=False, server_default=""),
        sa.Column("source_type", sa.String(length=32), nullable=False, server_default="auto"),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["document_id"], ["documents.document_id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("task_id"),
    )
    op.create_index("ix_revision_tasks_topic", "revision_tasks", ["topic"], unique=False)
    op.create_index("ix_revision_tasks_scheduled_date", "revision_tasks", ["scheduled_date"], unique=False)
    op.create_index("ix_revision_tasks_status", "revision_tasks", ["status"], unique=False)

    op.create_table(
        "revision_history",
        sa.Column("history_id", sa.String(length=64), nullable=False),
        sa.Column("task_id", sa.String(length=64), nullable=True),
        sa.Column("topic", sa.String(length=255), nullable=False),
        sa.Column("action", sa.String(length=64), nullable=False, server_default="Completed Revision"),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["task_id"], ["revision_tasks.task_id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("history_id"),
    )
    op.create_index("ix_revision_history_topic", "revision_history", ["topic"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_revision_history_topic", table_name="revision_history")
    op.drop_table("revision_history")
    op.drop_index("ix_revision_tasks_status", table_name="revision_tasks")
    op.drop_index("ix_revision_tasks_scheduled_date", table_name="revision_tasks")
    op.drop_index("ix_revision_tasks_topic", table_name="revision_tasks")
    op.drop_table("revision_tasks")
