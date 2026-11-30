import json
import logging
import secrets
import string
import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, BackgroundTasks, HTTPException, Depends, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.schemas.quiz import (
    QuizRequest,
    GradeAnswerRequest,
    StudentQuizDetailResponse,
    StudentQuestionRead,
    QuizUpdateRequest,
    AssignStudentRequest,
    ClassroomCreateRequest,
    JoinClassroomRequest,
    ClassroomResponse,
    QuizClassroomUpdateRequest,
)
from app.models import User, Classroom, ClassroomMembership, Quiz, Submission, QuizAttempt
from app.api.dependencies import get_db_session, get_current_user, require_teacher, require_student
from app.services.quiz_service import (
    assemble_quiz_from_pool_and_llm,
    backfill_quiz_explanations,
    prepare_publish_context,
    stream_publish_quiz_events,
    validate_source_payload,
    publish_quiz_workflow,
    resolve_question_count,
    resolve_course_material,
)
from app.services.ai_generator import generate_quiz
from app.services.ai_grader import grade_open_answer
from app.crud.crud_quiz import (
    list_quizzes,
    list_faculty_pending_assignments,
    get_quiz_by_id,
    delete_quiz,
    update_quiz,
    assign_student_to_quiz,
    quiz_is_assigned_to_student,
    quiz_is_visible_to_student,
    get_student_class_ids,
    get_or_create_in_progress_attempt,
    move_quiz_to_classroom,
    soft_delete_classroom,
)
from app.core.rate_limit import ai_concurrency_limit, rate_limit

router = APIRouter()
logger = logging.getLogger("quiz_hero")


@router.post("/generate-quiz")
async def generate_quiz_endpoint(
    request: QuizRequest,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_teacher),
    _rate_limit: None = Depends(rate_limit(5, 60, authenticated=True)),
    _ai_limit: None = Depends(ai_concurrency_limit(authenticated=True)),
):
    validate_source_payload(request)
    try:
        topic_title = (request.topic or "").strip() or (request.file_name if request.file_name else "Course Assessment")
        count = resolve_question_count(request, default=10)
        raw_sections = getattr(request, "sections", None)
        sections_dict = [s.model_dump() for s in raw_sections] if raw_sections else None

        material = await resolve_course_material(request, current_user.email, db)
        questions, fallback_notice, served_from_cache = await assemble_quiz_from_pool_and_llm(
            request,
            material,
            db,
            topic_title=topic_title,
            count=count,
            sections_dict=sections_dict,
        )
        return {
            "quiz_data": questions,
            "fallback_notice": fallback_notice,
            "served_from_cache": served_from_cache,
        }
    except HTTPException:
        raise
    except json.JSONDecodeError:
        raise HTTPException(status_code=502, detail="AI returned invalid JSON. Please try again.")
    except ValueError as e:
        raise HTTPException(status_code=502, detail=f"Assessment generation failed: {str(e)}")
    except Exception as e:
        logger.exception("Failed to generate quiz: %s", e)
        raise HTTPException(status_code=500, detail="Internal server error")


@router.post("/publish-quiz-stream")
async def publish_quiz_stream_endpoint(
    request: QuizRequest,
    http_request: Request,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_teacher),
    _rate_limit: None = Depends(rate_limit(10, 60, authenticated=True)),
    _ai_limit: None = Depends(ai_concurrency_limit(authenticated=True)),
):
    validate_source_payload(request)
    topic_title, sections_dict, count = await prepare_publish_context(request, current_user.email, db)
    material = await resolve_course_material(request, current_user.email, db)
    return StreamingResponse(
        stream_publish_quiz_events(
            request,
            http_request,
            current_user.email,
            background_tasks,
            topic_title=topic_title,
            sections_dict=sections_dict,
            count=count,
            material=material,
        ),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/publish-quiz")
async def publish_quiz_endpoint(
    request: QuizRequest,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_teacher),
    _rate_limit: None = Depends(rate_limit(10, 60, authenticated=True)),
    _ai_limit: None = Depends(ai_concurrency_limit(authenticated=True)),
):
    validate_source_payload(request)
    try:
        new_quiz, fallback_notice = await publish_quiz_workflow(request, current_user.email, db)
        served_from_cache = getattr(request, "_served_from_cache", False)
        persisted_quiz = await get_quiz_by_id(db, new_quiz.id)
        if not persisted_quiz:
            raise HTTPException(status_code=500, detail="Assessment was created but could not be loaded for review.")
        if any(
            not (question.explanation or "").strip()
            or (question.quiz_type == "Open Ended" and not (question.grading_rubric or "").strip())
            for question in persisted_quiz.questions
        ):
            background_tasks.add_task(backfill_quiz_explanations, persisted_quiz.id)
        return {
            "message": "Assessment draft created for review.",
            "fallback_notice": fallback_notice,
            "served_from_cache": served_from_cache,
                "quiz": {
                    "id": persisted_quiz.id,
                    "topic": persisted_quiz.topic,
                    "quiz_type": persisted_quiz.quiz_type,
                    "question_count": persisted_quiz.question_count,
                    "review_status": persisted_quiz.review_status,
                    "question_time_limit_seconds": persisted_quiz.question_time_limit_seconds,

                "questions": [
                    {
                        "id": question.id,
                        "question": question.question_text,
                        "options": [option.option_text for option in question.options],
                        "answer": question.answer,
                        "explanation": question.explanation or "",
                        "grading_rubric": question.grading_rubric,
                        "quiz_type": question.quiz_type,
                        "section_name": question.section_name,
                    }
                    for question in persisted_quiz.questions
                ],
            }
        }
    except HTTPException:
        raise
    except json.JSONDecodeError:
        raise HTTPException(status_code=502, detail="AI returned invalid JSON. Please try again.")
    except ValueError as e:
        raise HTTPException(status_code=502, detail=f"Assessment generation failed: {str(e)}")
    except Exception as e:
        logger.exception("Failed to publish quiz: %s", e)
        raise HTTPException(status_code=500, detail="Internal server error")


@router.post("/publish-quiz-stream")
async def publish_quiz_stream_endpoint(
    request: QuizRequest,
    http_request: Request,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_teacher),
    _rate_limit: None = Depends(rate_limit(10, 60, authenticated=True)),
    _ai_limit: None = Depends(ai_concurrency_limit(authenticated=True)),
):
    validate_source_payload(request)
    topic_title, sections_dict, count = await prepare_publish_context(request, current_user.email, db)
    material = await resolve_course_material(request, current_user.email, db)
    return StreamingResponse(
        stream_publish_quiz_events(
            request,
            http_request,
            current_user.email,
            background_tasks,
            topic_title=topic_title,
            sections_dict=sections_dict,
            count=count,
            material=material,
        ),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/quizzes")
async def list_quizzes_endpoint(
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user)
):
    quizzes = await list_quizzes(db)
    is_student = current_user.role.upper() == "STUDENT"
    attempt_counts: dict[str, int] = {}
    members_by_classroom: dict[str, set[str]] = {}

    if is_student:
        class_ids = await get_student_class_ids(db, current_user.email)
        quizzes = [
            q for q in quizzes
            if q.review_status == "published"
            and quiz_is_visible_to_student(q, current_user.email, class_ids)
        ]
        if quizzes:
            sub_result = await db.execute(
                select(Submission.quiz_id, Submission.student_email).where(
                    Submission.quiz_id.in_([q.id for q in quizzes])
                )
            )
            normalized_user_email = current_user.email.strip().lower()
            for quiz_id, student_email in sub_result.all():
                if (student_email or "").strip().lower() == normalized_user_email:
                    attempt_counts[quiz_id] = attempt_counts.get(quiz_id, 0) + 1
    else:
        quizzes = [
            q for q in quizzes
            if not q.created_by_email
            or q.created_by_email.lower() == current_user.email.lower()
        ]
        classroom_ids = {q.classroom_id for q in quizzes if q.classroom_id}
        if classroom_ids:
            members_result = await db.execute(
                select(ClassroomMembership.classroom_id, ClassroomMembership.student_email).where(
                    ClassroomMembership.classroom_id.in_(classroom_ids)
                )
            )
            for cid, email in members_result.all():
                if email and email.strip():
                    members_by_classroom.setdefault(cid, set()).add(email.strip().lower())

    serialized_quizzes = []
    for q in quizzes:
        direct_assigned = {
            email.strip().lower()
            for email in (q.assigned_student_emails or [])
            if email and email.strip()
        }
        class_assigned = members_by_classroom.get(q.classroom_id, set()) if q.classroom_id else set()
        assigned_count = len(direct_assigned | class_assigned)

        attempts_used = attempt_counts.get(q.id, 0)
        is_completed = attempts_used > 0
        retake_locked = is_student and is_completed and (
            not q.allow_retakes
            or (
                q.max_attempts is not None
                and q.max_attempts > 0
                and attempts_used >= q.max_attempts
            )
        )
        serialized_quizzes.append(
            {
                "id": q.id,
                "topic": q.topic,
                "quiz_type": q.quiz_type,
                "question_count": q.question_count,
                "created_by_email": q.created_by_email,
                "created_at": q.created_at,
                "course_code": q.course_code,
                "class_section": q.class_section,
                "classroom_id": q.classroom_id,
                "available_from": q.available_from,
                "due_at": q.due_at,
                "assigned_student_emails": q.assigned_student_emails or [],
                "assigned_count": assigned_count,
                "review_status": q.review_status,
                "question_time_limit_seconds": q.question_time_limit_seconds,
                "allow_retakes": q.allow_retakes,
                "max_attempts": q.max_attempts,
                "attempts_used": attempts_used,
                "is_completed": is_completed,
                "retake_locked": retake_locked,
            }
        )
    return {"quizzes": serialized_quizzes}


@router.post("/classrooms", response_model=ClassroomResponse)
async def create_classroom_endpoint(
    request: ClassroomCreateRequest,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_teacher),
):
    name = request.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Class name cannot be empty.")
    invite_code = "".join(secrets.choice(string.ascii_uppercase + string.digits) for _ in range(8))
    classroom = Classroom(
        id=str(uuid.uuid4())[:8],
        name=name,
        course_code=request.course_code.strip() if request.course_code else None,
        class_section=request.class_section.strip() if request.class_section else None,
        invite_code=invite_code,
        created_by_email=current_user.email,
    )
    db.add(classroom)
    await db.commit()
    await db.refresh(classroom)
    return classroom


@router.get("/classrooms", response_model=list[ClassroomResponse])
async def list_classrooms_endpoint(
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    if current_user.role.upper() == "TEACHER":
        result = await db.execute(
            select(Classroom).where(
                Classroom.created_by_email == current_user.email,
                Classroom.is_active.is_(True),
            )
        )
        return result.scalars().all()
    normalized_email = current_user.email.strip().lower()
    result = await db.execute(
        select(Classroom)
        .join(ClassroomMembership, ClassroomMembership.classroom_id == Classroom.id)
        .where(
            ClassroomMembership.student_email == normalized_email,
            Classroom.is_active.is_(True),
        )
    )
    return result.scalars().all()


@router.get("/classrooms/{classroom_id}/members")
async def list_classroom_members_endpoint(
    classroom_id: str,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_teacher),
):
    classroom_result = await db.execute(
        select(Classroom).where(
            Classroom.id == classroom_id,
            Classroom.created_by_email == current_user.email,
            Classroom.is_active.is_(True),
        )
    )
    classroom = classroom_result.scalar_one_or_none()
    if not classroom:
        raise HTTPException(status_code=404, detail="Class not found.")

    member_result = await db.execute(
        select(ClassroomMembership).where(
            ClassroomMembership.classroom_id == classroom_id
        ).order_by(ClassroomMembership.joined_at.desc())
    )
    memberships = member_result.scalars().all()
    quiz_result = await db.execute(
        select(Quiz).where(Quiz.classroom_id == classroom_id)
    )
    class_quizzes = quiz_result.scalars().all()
    submission_result = await db.execute(
        select(Submission.quiz_id, Submission.student_email).where(
            Submission.quiz_id.in_([quiz.id for quiz in class_quizzes])
        )
    ) if class_quizzes else None
    completed = {
        (quiz_id, email.strip().lower())
        for quiz_id, email in (submission_result.all() if submission_result else [])
    }

    return {
        "classroom": classroom,
        "members": [
            {
                "student_email": membership.student_email,
                "joined_at": membership.joined_at,
                "assigned_assessments": [
                    {
                        "id": quiz.id,
                        "topic": quiz.topic,
                        "completed": (quiz.id, membership.student_email.lower()) in completed,
                    }
                    for quiz in class_quizzes
                    if quiz_is_visible_to_student(quiz, membership.student_email, {classroom_id})
                    or quiz.classroom_id == classroom_id
                ],
            }
            for membership in memberships
        ],
    }


@router.delete("/classrooms/{classroom_id}")
async def delete_classroom_endpoint(
    classroom_id: str,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_teacher),
):
    """Soft-delete a class, detach its quizzes, and remove memberships."""
    classroom_result = await db.execute(
        select(Classroom).where(
            Classroom.id == classroom_id,
            Classroom.created_by_email == current_user.email,
        )
    )
    classroom = classroom_result.scalar_one_or_none()
    if not classroom or not classroom.is_active:
        raise HTTPException(status_code=404, detail="Class not found or already deleted.")

    detached_quizzes = await soft_delete_classroom(db, classroom_id)
    if detached_quizzes is None:
        raise HTTPException(status_code=404, detail="Class not found or already deleted.")

    return {
        "message": "Class deleted successfully. Its assessments are now unassigned.",
        "classroom_id": classroom_id,
        "detached_quizzes": detached_quizzes,
    }


@router.post("/classrooms/join", response_model=ClassroomResponse)
async def join_classroom_endpoint(
    request: JoinClassroomRequest,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_student),
):
    invite_code = request.invite_code.strip().upper()
    result = await db.execute(
        select(Classroom).where(
            Classroom.invite_code == invite_code,
            Classroom.is_active.is_(True),
        )
    )
    classroom = result.scalar_one_or_none()
    if not classroom:
        raise HTTPException(status_code=404, detail="Class invite code not found or inactive.")
    normalized_email = current_user.email.strip().lower()
    existing = await db.execute(
        select(ClassroomMembership).where(
            ClassroomMembership.classroom_id == classroom.id,
            ClassroomMembership.student_email == normalized_email,
        )
    )
    if not existing.scalar_one_or_none():
        db.add(ClassroomMembership(classroom_id=classroom.id, student_email=normalized_email))
        await db.commit()
    return classroom


@router.get("/faculty-assigned-assessments")
async def list_faculty_assigned_assessments_endpoint(
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_teacher),
):
    return {
        "quizzes": await list_faculty_pending_assignments(db, current_user.email)
    }


@router.get("/quizzes/{quiz_id}", response_model=StudentQuizDetailResponse)
async def get_quiz_endpoint(
    quiz_id: str,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user)
):
    """
    Student-facing assessment fetch.
    STRICT ANTI-DEVTOOLS PROTECTION:
    Questions are serialized exclusively through StudentQuestionRead,
    which strips away all answers, correct_answers, and explanations.
    """
    quiz = await get_quiz_by_id(db, quiz_id)
    if not quiz:
        raise HTTPException(status_code=404, detail="Assessment not found")
    attempts_used = 0
    is_completed = False
    retake_locked = False
    lock_reason: str | None = None
    attempt_id: int | None = None

    if current_user.role.upper() == "STUDENT":
        if quiz.review_status != "published":
            raise HTTPException(status_code=403, detail="This assessment is still under faculty review.")
        class_ids = await get_student_class_ids(db, current_user.email)
        if not quiz_is_visible_to_student(quiz, current_user.email, class_ids):
            raise HTTPException(status_code=403, detail="This assessment is not currently available to your account.")

        sub_result = await db.execute(
            select(Submission.student_email).where(Submission.quiz_id == quiz.id)
        )
        normalized_user_email = current_user.email.strip().lower()
        attempts_used = sum(
            1 for email in sub_result.scalars().all()
            if (email or "").strip().lower() == normalized_user_email
        )
        is_completed = attempts_used > 0
        if is_completed:
            if not quiz.allow_retakes:
                retake_locked = True
                lock_reason = "You have already completed this assessment. Retakes are not allowed."
            elif quiz.max_attempts is not None and quiz.max_attempts > 0 and attempts_used >= quiz.max_attempts:
                retake_locked = True
                lock_reason = "Maximum number of attempts reached for this assessment."

        if not retake_locked:
            attempt = await get_or_create_in_progress_attempt(
                db, quiz.id, current_user.email, student_id=current_user.id
            )
            attempt_id = attempt.id

    student_questions = []
    if not retake_locked:
        for q in quiz.questions:
            options = [opt.option_text for opt in q.options] if getattr(q, 'options', None) else []
            sq = StudentQuestionRead(
                id=q.id,
                question=q.question_text,
                options=options,
                quiz_type=q.quiz_type,
                section_name=q.section_name
            )
            student_questions.append(sq)

    return StudentQuizDetailResponse(
        id=quiz.id,
        topic=quiz.topic,
        quiz_type=quiz.quiz_type,
        question_count=quiz.question_count,
        created_by_email=quiz.created_by_email,
        created_at=quiz.created_at,
        course_code=quiz.course_code,
        class_section=quiz.class_section,
        available_from=quiz.available_from,
        due_at=quiz.due_at,
        question_time_limit_seconds=quiz.question_time_limit_seconds,
        allow_retakes=quiz.allow_retakes,
        max_attempts=quiz.max_attempts,
        attempts_used=attempts_used,
        is_completed=is_completed,
        retake_locked=retake_locked,
        lock_reason=lock_reason,
        attempt_id=attempt_id,
        questions=student_questions,
    )


@router.get("/quizzes/{quiz_id}/answers")
async def get_quiz_answers_endpoint(
    quiz_id: str,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_teacher)
):
    """
    Faculty-only answer key inspection.
    Protected strictly with require_teacher.
    """
    quiz = await get_quiz_by_id(db, quiz_id)
    if not quiz:
        raise HTTPException(status_code=404, detail="Assessment not found")
    if not quiz.created_by_email or quiz.created_by_email.lower() != current_user.email.lower():
        raise HTTPException(status_code=403, detail="You can only review your own assessments.")
    answers_data = []
    for q in quiz.questions:
        options = [opt.option_text for opt in q.options] if getattr(q, 'options', None) else []
        answers_data.append({
            "id": q.id,
            "question": q.question_text,
            "options": options,
            "answer": q.answer,
            "explanation": q.explanation or "",
            "grading_rubric": q.grading_rubric,
            "quiz_type": q.quiz_type,
            "section_name": q.section_name
        })
    return {
        "quiz_id": quiz.id,
        "topic": quiz.topic,
        "quiz_type": quiz.quiz_type,
        "questions": answers_data
    }


@router.put("/quizzes/{quiz_id}")
async def update_quiz_endpoint(
    quiz_id: str,
    request: QuizUpdateRequest,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_teacher)
):
    """
    Update an existing assessment topic, questions, options, and answer keys.
    Protected strictly with require_teacher.
    """
    if not request.topic or not request.topic.strip():
        raise HTTPException(status_code=400, detail="Assessment topic title cannot be empty")
    if not request.questions or len(request.questions) == 0:
        raise HTTPException(status_code=400, detail="Assessment must contain at least 1 question")
    quiz = await get_quiz_by_id(db, quiz_id)
    if not quiz:
        raise HTTPException(status_code=404, detail="Assessment not found")
    if not quiz.created_by_email or quiz.created_by_email.lower() != current_user.email.lower():
        raise HTTPException(status_code=403, detail="You can only edit your own assessments.")

    def normalize_dt(dt: datetime | None) -> datetime | None:
        if dt is None:
            return None
        if dt.tzinfo is None:
            return dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)

    update_available_from = "available_from" in request.model_fields_set
    update_due_at = "due_at" in request.model_fields_set
    update_allow_retakes = "allow_retakes" in request.model_fields_set
    update_max_attempts = "max_attempts" in request.model_fields_set

    norm_available_from = normalize_dt(request.available_from) if update_available_from else normalize_dt(quiz.available_from)
    norm_due_at = normalize_dt(request.due_at) if update_due_at else normalize_dt(quiz.due_at)

    if norm_available_from is not None and norm_due_at is not None:
        if norm_available_from >= norm_due_at:
            raise HTTPException(
                status_code=422,
                detail="Available From must be earlier than the Deadline.",
            )

    if request.question_time_limit_seconds is not None and request.question_time_limit_seconds < 1:
        raise HTTPException(status_code=422, detail="question_time_limit_seconds must be at least 1 when provided.")
    update_question_time_limit_seconds = "question_time_limit_seconds" in request.model_fields_set

    updated = await update_quiz(
        db=db,
        quiz_id=quiz_id,
        topic=request.topic,
        questions_data=[q.model_dump() for q in request.questions],
        available_from=norm_available_from if update_available_from else quiz.available_from,
        due_at=norm_due_at if update_due_at else quiz.due_at,
        update_available_from=update_available_from,
        update_due_at=update_due_at,
        allow_retakes=request.allow_retakes if update_allow_retakes else None,
        update_allow_retakes=update_allow_retakes,
        max_attempts=request.max_attempts if update_max_attempts else None,
        update_max_attempts=update_max_attempts,
        question_time_limit_seconds=request.question_time_limit_seconds if update_question_time_limit_seconds else None,
        update_question_time_limit_seconds=update_question_time_limit_seconds,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Assessment not found")

    return {"message": "Assessment updated successfully", "quiz_id": quiz_id}


@router.post("/quizzes/{quiz_id}/publish")
async def publish_reviewed_quiz_endpoint(
    quiz_id: str,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_teacher),
):
    quiz = await get_quiz_by_id(db, quiz_id)
    if not quiz:
        raise HTTPException(status_code=404, detail="Assessment not found")
    if not quiz.created_by_email or quiz.created_by_email.lower() != current_user.email.lower():
        raise HTTPException(status_code=403, detail="You can only publish your own assessments.")
    if quiz.review_status == "published":
        return {"message": "Assessment is already published.", "quiz_id": quiz_id}
    quiz.review_status = "published"
    await db.commit()
    return {"message": "Assessment approved and published.", "quiz_id": quiz_id}


@router.post("/quizzes/{quiz_id}/assign")
async def assign_student_endpoint(
    quiz_id: str,
    request: AssignStudentRequest,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_teacher),
):
    quiz = await get_quiz_by_id(db, quiz_id)
    if not quiz:
        raise HTTPException(status_code=404, detail="Assessment not found")
    if not quiz.created_by_email or quiz.created_by_email.lower() != current_user.email.lower():
        raise HTTPException(status_code=403, detail="You can only assign students to your own assessments.")

    quiz, already_assigned = await assign_student_to_quiz(
        db=db,
        quiz_id=quiz_id,
        student_email=request.student_email,
    )
    if not quiz:
        raise HTTPException(status_code=404, detail="Assessment not found")

    return {
        "message": (
            "Assessment was already assigned to this student."
            if already_assigned
            else "Assessment assigned successfully."
        ),
        "quiz_id": quiz.id,
        "student_email": request.student_email,
        "already_assigned": already_assigned,
    }


@router.patch("/quizzes/{quiz_id}/classroom")
async def move_quiz_to_classroom_endpoint(
    quiz_id: str,
    request: QuizClassroomUpdateRequest,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_teacher),
):
    """Move an assessment into a class, or detach it by sending null."""
    quiz = await get_quiz_by_id(db, quiz_id)
    if not quiz:
        raise HTTPException(status_code=404, detail="Assessment not found")
    if not quiz.created_by_email or quiz.created_by_email.lower() != current_user.email.lower():
        raise HTTPException(status_code=403, detail="You can only move your own assessments.")

    target_classroom_id = request.classroom_id
    if target_classroom_id is not None and target_classroom_id.strip():
        target_classroom_id = target_classroom_id.strip()
        classroom_result = await db.execute(
            select(Classroom).where(
                Classroom.id == target_classroom_id,
                Classroom.created_by_email == current_user.email,
                Classroom.is_active.is_(True),
            )
        )
        if not classroom_result.scalar_one_or_none():
            raise HTTPException(status_code=404, detail="Class not found or inactive.")
    else:
        target_classroom_id = None

    updated = await move_quiz_to_classroom(db, quiz_id, target_classroom_id)
    if not updated:
        raise HTTPException(status_code=404, detail="Assessment not found")

    return {
        "message": (
            "Assessment moved to class successfully."
            if target_classroom_id
            else "Assessment moved to Unassigned."
        ),
        "quiz_id": quiz_id,
        "classroom_id": updated.classroom_id,
    }


@router.delete("/quizzes/{quiz_id}")
async def delete_quiz_endpoint_handler(
    quiz_id: str,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_teacher)
):
    quiz = await get_quiz_by_id(db, quiz_id)
    if not quiz:
        raise HTTPException(status_code=404, detail="Assessment not found")
    if not quiz.created_by_email or quiz.created_by_email.lower() != current_user.email.lower():
        raise HTTPException(status_code=403, detail="You can only delete your own assessments.")

    success = await delete_quiz(db, quiz_id)
    if not success:
        raise HTTPException(status_code=404, detail="Assessment not found or already deleted")
        
    return {"message": "Assessment deleted successfully", "quiz_id": quiz_id}


@router.post("/grade-answer")
async def grade_answer_endpoint(
    request: GradeAnswerRequest,
    current_user: User = Depends(get_current_user),
    _rate_limit: None = Depends(rate_limit(30, 60, authenticated=True)),
    _ai_limit: None = Depends(ai_concurrency_limit(authenticated=True)),
):
    try:
        result = await grade_open_answer(
            request.question, request.correct_answer, request.user_answer, request.quiz_type
        )
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to grade answer: {str(e)}")
