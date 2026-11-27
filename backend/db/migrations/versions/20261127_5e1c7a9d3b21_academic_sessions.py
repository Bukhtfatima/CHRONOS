"""academic sessions (FR-09)

Revision ID: 5e1c7a9d3b21
Revises: 64adb4cd8c87
Create Date: 2026-11-27 12:00:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "5e1c7a9d3b21"
down_revision: str | None = "64adb4cd8c87"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "academic_sessions",
        sa.Column("session_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=50), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "end_date > start_date", name=op.f("ck_academic_sessions_end_after_start")
        ),
        sa.PrimaryKeyConstraint("session_id", name=op.f("pk_academic_sessions")),
        sa.UniqueConstraint("name", name=op.f("uq_academic_sessions_name")),
    )
    op.create_index(
        op.f("ix_academic_sessions_start_date"), "academic_sessions", ["start_date"], unique=False
    )
    # Two sessions may never share a day (inclusive date ranges).
    op.execute(
        "ALTER TABLE academic_sessions ADD CONSTRAINT ex_academic_sessions_no_overlap "
        "EXCLUDE USING gist (daterange(start_date, end_date, '[]') WITH &&)"
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_academic_sessions_start_date"), table_name="academic_sessions")
    op.drop_table("academic_sessions")
