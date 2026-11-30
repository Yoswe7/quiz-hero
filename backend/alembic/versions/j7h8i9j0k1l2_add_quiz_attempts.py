"""add quiz_attempts table

Revision ID: j7h8i9j0k1l2
Revises: i6g7h8i9j0k1
Create Date: 2026-11-30 21:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "j7h8i9j0k1l2"
down_revision: Union[str, Sequence[str], None] = "i6g7h8i9j0k1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("quiz_attempts"):
        op.create_table(
            "quiz_attempts",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("quiz_id", sa.String(), sa.ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False),
            sa.Column("student_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("student_email", sa.String(), nullable=False),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="in_progress"),
            sa.Column("started_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("submission_id", sa.Integer(), sa.ForeignKey("submissions.id", ondelete="SET NULL"), nullable=True),
        )
    existing_indexes = {idx["name"] for idx in sa.inspect(bind).get_indexes("quiz_attempts")}
    for name, columns in (
        ("ix_quiz_attempts_quiz_id", ["quiz_id"]),
        ("ix_quiz_attempts_student_id", ["student_id"]),
        ("ix_quiz_attempts_student_email", ["student_email"]),
        ("ix_quiz_attempts_status", ["status"]),
        ("ix_quiz_attempts_submission_id", ["submission_id"]),
    ):
        if name not in existing_indexes:
            op.create_index(name, "quiz_attempts", columns, unique=False)
    if "uq_quiz_attempts_active_student_quiz" not in existing_indexes:
        op.create_index(
            "uq_quiz_attempts_active_student_quiz",
            "quiz_attempts",
            ["quiz_id", "student_id"],
            unique=True,
            postgresql_where=sa.text("status = 'in_progress'"),
            sqlite_where=sa.text("status = 'in_progress'"),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if inspector.has_table("quiz_attempts"):
        existing_indexes = {idx["name"] for idx in inspector.get_indexes("quiz_attempts")}
        for name in (
            "uq_quiz_attempts_active_student_quiz",
            "ix_quiz_attempts_submission_id",
            "ix_quiz_attempts_status",
            "ix_quiz_attempts_student_email",
            "ix_quiz_attempts_student_id",
            "ix_quiz_attempts_quiz_id",
        ):
            if name in existing_indexes:
                op.drop_index(name, table_name="quiz_attempts")
        op.drop_table("quiz_attempts")
