from datetime import datetime, timezone
from typing import Optional
from sqlmodel import SQLModel, Field, Relationship
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Index, Integer, JSON, String, func, text

class Option(SQLModel, table=True):
    __tablename__ = "options"
    id: int | None = Field(default=None, primary_key=True)
    question_id: int = Field(foreign_key="questions.id")
    option_text: str
    order_index: int = Field(default=0)

    question: "Question" = Relationship(back_populates="options")

class Question(SQLModel, table=True):
    __tablename__ = "questions"
    id: int | None = Field(default=None, primary_key=True)
    quiz_id: str = Field(foreign_key="quizzes.id")
    question_text: str
    quiz_type: str
    section_name: str | None = Field(default=None)
    answer: str
    explanation: str | None = Field(default=None)
    grading_rubric: str | None = Field(default=None)
    order_index: int = Field(default=0)

    quiz: "Quiz" = Relationship(back_populates="questions")
    options: list[Option] = Relationship(
        back_populates="question",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"}
    )

class Quiz(SQLModel, table=True):
    __tablename__ = "quizzes"
    id: str = Field(primary_key=True)
    topic: str
    quiz_type: str
    question_count: int
    created_by_email: str | None = Field(default=None, index=True, foreign_key="users.email")
    course_code: str | None = Field(default=None, index=True)
    class_section: str | None = Field(default=None, index=True)
    classroom_id: str | None = Field(default=None, index=True, foreign_key="classrooms.id")
    available_from: datetime | None = Field(default=None, sa_column=Column(DateTime(timezone=True), nullable=True))
    due_at: datetime | None = Field(default=None, sa_column=Column(DateTime(timezone=True), nullable=True))
    assigned_student_emails: list[str] = Field(
        default_factory=list,
        sa_column=Column(JSON, nullable=False, default=list),
    )
    is_assigned: bool = Field(default=False, sa_column=Column(Boolean, nullable=False, default=False))
    allow_retakes: bool = Field(default=False, sa_column=Column(Boolean, nullable=False, default=False))
    max_attempts: int | None = Field(default=None, sa_column=Column(Integer, nullable=True))
    question_time_limit_seconds: Optional[int] = Field(default=None, sa_column=Column(Integer, nullable=True))
    review_status: str = Field(default="draft", index=True)
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), server_default=func.now())
    )

    questions: list[Question] = Relationship(
        back_populates="quiz",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"}
    )


class QuizSession(SQLModel, table=True):
    __tablename__ = "quiz_sessions"
    id: int | None = Field(default=None, primary_key=True)
    quiz_id: str = Field(foreign_key="quizzes.id", index=True)
    student_email: str = Field(index=True)
    started_at: datetime = Field(sa_column=Column(DateTime(timezone=True), nullable=False))
    expires_at: datetime = Field(sa_column=Column(DateTime(timezone=True), nullable=False))
    is_completed: bool = Field(
        default=False,
        sa_column=Column(Boolean, nullable=False, server_default=func.false()),
    )


class QuizAttempt(SQLModel, table=True):
    """Tracks a student's attempt at an assessment."""

    __tablename__ = "quiz_attempts"
    __table_args__ = (
        Index(
            "uq_quiz_attempts_active_student_quiz",
            "quiz_id",
            "student_id",
            unique=True,
            postgresql_where=text("status = 'in_progress'"),
            sqlite_where=text("status = 'in_progress'"),
        ),
    )

    id: int | None = Field(default=None, primary_key=True)
    quiz_id: str = Field(
        sa_column=Column(
            String,
            ForeignKey("quizzes.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        )
    )
    student_id: int = Field(
        sa_column=Column(
            Integer,
            ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        )
    )
    student_email: str = Field(
        sa_column=Column(String, nullable=False, index=True)
    )
    status: str = Field(
        default="in_progress",
        sa_column=Column(
            String(32),
            nullable=False,
            server_default="in_progress",
            index=True,
        ),
    )
    started_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc),
        sa_column=Column(
            DateTime(timezone=True),
            server_default=func.now(),
            nullable=False,
        ),
    )
    completed_at: datetime | None = Field(
        default=None,
        sa_column=Column(DateTime(timezone=True), nullable=True),
    )
    submission_id: int | None = Field(
        default=None,
        sa_column=Column(
            Integer,
            ForeignKey("submissions.id", ondelete="SET NULL"),
            nullable=True,
            index=True,
        ),
    )
