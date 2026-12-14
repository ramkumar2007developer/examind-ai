"""add exam_sources, exam_updates, exam_update_history, and source_check_logs tables

Revision ID: 0005_add_exam_updates_tables
Revises: 0004_add_personal_chat_tables
Create Date: 2026-12-14 18:00:00.000000
"""

from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "0005_add_exam_updates_tables"
down_revision: Union[str, Sequence[str], None] = "0004_add_personal_chat_tables"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "exam_sources",
        sa.Column("source_id", sa.String(length=32), nullable=False),
        sa.Column("organization", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("base_url", sa.String(length=500), nullable=False),
        sa.Column("notifications_url", sa.String(length=500), nullable=False),
        sa.Column("calendar_url", sa.String(length=500), nullable=False),
        sa.Column("syllabus_url", sa.String(length=500), nullable=True),
        sa.Column("pyq_url", sa.String(length=500), nullable=True),
        sa.Column("last_checked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_status", sa.String(length=32), nullable=False, server_default="never"),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("items_found", sa.Integer(), nullable=False, server_default="0"),
        sa.PrimaryKeyConstraint("source_id"),
    )
    op.create_table(
        "exam_updates",
        sa.Column("update_id", sa.String(length=64), nullable=False),
        sa.Column("source_id", sa.String(length=32), nullable=False),
        sa.Column("organization", sa.String(length=32), nullable=False),
        sa.Column("dedup_key", sa.String(length=128), nullable=False),
        sa.Column("exam_name", sa.String(length=500), nullable=False),
        sa.Column("update_title", sa.String(length=500), nullable=False),
        sa.Column("category", sa.String(length=64), nullable=False, server_default="Notification"),
        sa.Column("important_details", sa.Text(), nullable=False, server_default=""),
        sa.Column("published_date", sa.String(length=64), nullable=True),
        sa.Column("application_start_date", sa.String(length=64), nullable=True),
        sa.Column("application_end_date", sa.String(length=64), nullable=True),
        sa.Column("exam_date", sa.String(length=64), nullable=True),
        sa.Column("verification_status", sa.String(length=32), nullable=False, server_default="Confirmed"),
        sa.Column("official_website_url", sa.String(length=500), nullable=False),
        sa.Column("pdf_url", sa.String(length=1000), nullable=True),
        sa.Column("content_hash", sa.String(length=64), nullable=False),
        sa.Column("last_checked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["source_id"], ["exam_sources.source_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("update_id"),
    )
    op.create_index("ix_exam_updates_source_id", "exam_updates", ["source_id"], unique=False)
    op.create_index("ix_exam_updates_organization", "exam_updates", ["organization"], unique=False)
    op.create_index("ix_exam_updates_dedup_key", "exam_updates", ["dedup_key"], unique=True)
    op.create_index("ix_exam_updates_category", "exam_updates", ["category"], unique=False)
    op.create_index("ix_exam_updates_verification_status", "exam_updates", ["verification_status"], unique=False)

    op.create_table(
        "exam_update_history",
        sa.Column("history_id", sa.String(length=64), nullable=False),
        sa.Column("update_id", sa.String(length=64), nullable=False),
        sa.Column("previous_title", sa.String(length=500), nullable=False),
        sa.Column("previous_details", sa.Text(), nullable=False, server_default=""),
        sa.Column("previous_status", sa.String(length=32), nullable=False),
        sa.Column("previous_exam_date", sa.String(length=64), nullable=True),
        sa.Column("change_note", sa.String(length=255), nullable=False, server_default="Updated from official source"),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["update_id"], ["exam_updates.update_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("history_id"),
    )
    op.create_index("ix_exam_update_history_update_id", "exam_update_history", ["update_id"], unique=False)

    op.create_table(
        "source_check_logs",
        sa.Column("log_id", sa.String(length=64), nullable=False),
        sa.Column("source_id", sa.String(length=32), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("items_fetched", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("new_items", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("updated_items", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("message", sa.Text(), nullable=False, server_default=""),
        sa.Column("checked_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["source_id"], ["exam_sources.source_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("log_id"),
    )
    op.create_index("ix_source_check_logs_source_id", "source_check_logs", ["source_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_source_check_logs_source_id", table_name="source_check_logs")
    op.drop_table("source_check_logs")
    op.drop_index("ix_exam_update_history_update_id", table_name="exam_update_history")
    op.drop_table("exam_update_history")
    op.drop_index("ix_exam_updates_verification_status", table_name="exam_updates")
    op.drop_index("ix_exam_updates_category", table_name="exam_updates")
    op.drop_index("ix_exam_updates_dedup_key", table_name="exam_updates")
    op.drop_index("ix_exam_updates_organization", table_name="exam_updates")
    op.drop_index("ix_exam_updates_source_id", table_name="exam_updates")
    op.drop_table("exam_updates")
    op.drop_table("exam_sources")
