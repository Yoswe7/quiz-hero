from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator
from typing import Any, Optional

class QuizSection(BaseModel):
    quiz_type: str
    question_count: int

class QuizRequest(BaseModel):
    topic: str | None = None
    question_count: int | None = None
    quiz_type: str | None = None
    sections: list[QuizSection] | None = None
    created_by_email: str | None = None
    source_type: str | None = None
    content_text: str | None = None
    file_base64: str | None = None
    file_mime_type: str | None = None
    file_name: str | None = None
    material_id: int | None = None
    course_code: str | None = None
    class_section: str | None = None
    classroom_id: str | None = None
    available_from: datetime | None = None
    due_at: datetime | None = None
    assigned_student_emails: list[str] = Field(default_factory=list)
    question_time_limit_seconds: int | None = Field(default=None, ge=1)
    generation_mode: Literal["fast", "complex"] = "fast"

    @field_validator("assigned_student_emails")
    @classmethod
    def normalize_assigned_emails(cls, value: list[str]) -> list[str]:
        normalized = {
            email.strip().lower()
            for email in value
            if email.strip()
        }
        invalid = [email for email in normalized if not email.endswith("@cvsu.edu.ph")]
        if invalid:
            raise ValueError("Assigned students must use verified @cvsu.edu.ph email addresses.")
        return sorted(normalized)

class AssignStudentRequest(BaseModel):
    student_email: str

    @field_validator("student_email")
    @classmethod
    def normalize_student_email(cls, value: str) -> str:
        normalized = value.strip().lower()
        if not normalized.endswith("@cvsu.edu.ph"):
            raise ValueError("Assigned students must use verified @cvsu.edu.ph email addresses.")
        return normalized

class ClassroomCreateRequest(BaseModel):
    name: str
    course_code: str | None = None
    class_section: str | None = None

class JoinClassroomRequest(BaseModel):
    invite_code: str

class ArchiveClassroomRequest(BaseModel):
    is_archived: bool

class ClassroomResponse(BaseModel):
    id: str
    name: str
    course_code: str | None = None
    class_section: str | None = None
    invite_code: str
    created_by_email: str
    is_archived: bool = False

class StudentAnswerSubmission(BaseModel):
    question: str
    user_answer: str
    question_id: int | None = None

class QuizSubmissionRequest(BaseModel):
    quiz_id: str
    topic: str
    answers: list[dict[str, Any]]
    total_questions: int | None = None
    score: float | None = None
    tab_switch_events: list[datetime] = Field(default_factory=list, max_length=1000)

class GradeAnswerRequest(BaseModel):
    question: str
    correct_answer: str
    user_answer: str
    quiz_type: str

class QuizSummaryResponse(BaseModel):
    id: str
    topic: str
    quiz_type: str
    question_count: int
    created_by_email: str | None = None
    created_at: datetime | None
    course_code: str | None = None
    class_section: str | None = None
    due_at: datetime | None = None
    question_time_limit_seconds: int | None = None

class StudentQuestionRead(BaseModel):
    """
    Dedicated anti-DevTools stripped question schema for students.
    Explicitly excludes 'answer', 'correct_answer', and 'explanation'.
    """
    id: int | None = None
    question: str
    options: list[str] = []
    quiz_type: str
    section_name: str | None = None

class StudentQuizDetailResponse(BaseModel):
    id: str
    topic: str
    quiz_type: str
    question_count: int
    created_by_email: str | None = None
    created_at: datetime | None
    course_code: str | None = None
    class_section: str | None = None
    available_from: datetime | None = None
    due_at: datetime | None = None
    question_time_limit_seconds: int | None = None
    allow_retakes: bool = False
    max_attempts: int | None = None
    attempts_used: int = 0
    is_completed: bool = False
    retake_locked: bool = False
    lock_reason: str | None = None
    questions: list[StudentQuestionRead]

class QuestionUpdate(BaseModel):
    id: int | None = None
    question: str
    options: list[str] = []
    answer: str
    quiz_type: str | None = None
    section_name: str | None = None

class QuizUpdateRequest(BaseModel):
    topic: str
    questions: list[QuestionUpdate]
    available_from: Optional[datetime] = None
    due_at: Optional[datetime] = None
    allow_retakes: Optional[bool] = None
    max_attempts: Optional[int] = Field(default=None, ge=1)
    question_time_limit_seconds: Optional[int] = Field(default=None, ge=1)
