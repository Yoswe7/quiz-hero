from datetime import datetime, timezone
from typing import Any, Optional
from sqlalchemy import Boolean, Column, DateTime, Float, Integer, JSON, String, Text, func
from sqlmodel import SQLModel, Field

class Submission(SQLModel, table=True):
    __tablename__ = "submissions"
    id: int | None = Field(default=None, primary_key=True)
    student_name: str
    student_email: str = Field(index=True)
    quiz_id: str = Field(index=True, foreign_key="quizzes.id")
    topic: str
    score: float
    total_questions: int
    percentage: float
    started_at: Optional[datetime] = Field(
        default=None,
        sa_column=Column(DateTime(timezone=True), nullable=True),
    )
    timed_out: bool = Field(
        default=False,
        sa_column=Column(Boolean, nullable=False, server_default=func.false()),
    )
    raw_score: float = Field(default=0.0, sa_column=Column("raw_score", Float, nullable=False))
    ai_score: float = Field(default=0.0, sa_column=Column("ai_score", Float, nullable=False, server_default="0"))
    adjusted_score: float | None = Field(default=None, sa_column=Column("adjusted_score", Float, nullable=True))
    is_verified: bool = Field(default=False, sa_column=Column("is_verified", Boolean, nullable=False, server_default="false"))
    grading_status: str = Field(default="ai_graded", sa_column=Column("grading_status", String, nullable=False, server_default="ai_graded"))
    score_overrides: list[dict[str, Any]] = Field(default=[], sa_column=Column("score_overrides", JSON))
    tab_switch_events: list[str] = Field(
        default_factory=list,
        sa_column=Column(JSON, nullable=False, default=list),
    )
    integrity_penalty_points: float = Field(
        default=0.0,
        sa_column=Column(Float, nullable=False, server_default="0"),
    )
    faculty_remarks: str | None = Field(default=None, sa_column=Column("faculty_remarks", Text, nullable=True))
    reviewed_by: int | None = Field(default=None, sa_column=Column("reviewed_by", Integer, nullable=True))
    reviewed_at: datetime | None = Field(
        default=None,
        sa_column=Column(
            DateTime(timezone=True), nullable=True
        ),
    )
    answers: list[dict[str, Any]] = Field(default=[], sa_column=Column(JSON))
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), server_default=func.now())
    )

    @property
    def final_score(self) -> float:
        return self.adjusted_score if self.adjusted_score is not None else self.raw_score
