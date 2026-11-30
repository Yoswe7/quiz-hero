from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select, update

from app.schemas.quiz import QuizSubmissionRequest
from app.models import QuizAttempt, ReviewItem, Submission, User
from app.api.dependencies import get_db_session, get_current_user, require_teacher
from app.crud.crud_submission import create_submission, get_submissions_by_role, delete_submission, get_submission_by_id
from app.crud.crud_quiz import (
    get_quiz_by_id,
    quiz_is_visible_to_student,
    get_student_class_ids,
    get_in_progress_attempt,
)
from app.services.ai_grader import grade_open_answer
from app.services.srs_services import create_or_get_item
from app.services.assessment_integrity import apply_tab_switch_penalty
from app.core.rate_limit import ai_concurrency_limit, rate_limit

router = APIRouter()


def _as_utc(value: datetime | None) -> datetime | None:
    """Normalize a timestamp read from the DB for safe UTC comparison.

    SQLite drops the offset on tz-aware columns (values come back naive, in UTC);
    Postgres returns tz-aware datetimes. Comparison with an aware 'now' needs
    both sides to agree.
    """
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)

@router.post("/submit-quiz")
async def submit_quiz(
    submission_req: QuizSubmissionRequest,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    _rate_limit: None = Depends(rate_limit(10, 60, authenticated=True)),
    _ai_limit: None = Depends(ai_concurrency_limit(authenticated=True)),
):
    """
    Server-side exclusive grading endpoint.
    Compares the student's submitted options directly against official DB questions.
    Answer keys are kept strictly on the server until submission is finalized.
    """
    official_quiz = await get_quiz_by_id(db, submission_req.quiz_id)
    if not official_quiz:
        raise HTTPException(status_code=404, detail="Assessment not found.")

    # A valid in-progress attempt lets a student finish even if the quiz was
    # detached from its class or its class was deleted mid-attempt.
    attempt = None
    if submission_req.attempt_id is not None:
        if current_user.id is None:
            raise HTTPException(status_code=401, detail="Invalid user account.")
        attempt = await get_in_progress_attempt(
            db,
            submission_req.attempt_id,
            official_quiz.id,
            current_user.id,
        )
        if attempt is None:
            raise HTTPException(
                status_code=403,
                detail="This attempt is no longer valid. Start the assessment again.",
            )

    if current_user.role.upper() == "STUDENT" and attempt is None:
        if official_quiz.review_status != "published":
            raise HTTPException(status_code=403, detail="This assessment is still under faculty review.")
        class_ids = await get_student_class_ids(db, current_user.email)
        if not quiz_is_visible_to_student(official_quiz, current_user.email, class_ids):
            raise HTTPException(status_code=403, detail="This assessment is not currently available to your account.")

    # Retake / attempt-limit enforcement. A pre-existing in-progress attempt
    # has already been validated and is allowed to complete.
    if attempt is None:
        existing_submissions = (
            await db.execute(
                select(Submission).where(Submission.quiz_id == official_quiz.id)
            )
        ).scalars().all()
        student_submissions = [
            s for s in existing_submissions
            if (s.student_email or "").strip().lower() == current_user.email.strip().lower()
        ]
        if student_submissions:
            if not official_quiz.allow_retakes:
                raise HTTPException(status_code=403, detail="Retakes are not allowed for this assessment.")
            if (
                official_quiz.allow_retakes
                and official_quiz.max_attempts is not None
                and official_quiz.max_attempts > 0
                and len(student_submissions) >= official_quiz.max_attempts
            ):
                raise HTTPException(status_code=403, detail="Maximum number of attempts reached for this assessment.")

    official_questions = official_quiz.questions or []
    total_q = len(official_questions)
    if total_q <= 0:
        raise HTTPException(status_code=400, detail="The assessment contains no registered questions.")

    calculated_score = 0.0
    verified_answers = []

    # Map user answers by question index or question text
    user_answers_list = submission_req.answers or []

    for i, q in enumerate(official_questions):
        # Match user response
        user_ans = ""
        if i < len(user_answers_list):
            user_ans = (user_answers_list[i].get("user_answer") or "").strip()
        else:
            # Fallback match by question text
            for item in user_answers_list:
                if item.get("question", "").strip().lower() == q.question_text.strip().lower():
                    user_ans = (item.get("user_answer") or "").strip()
                    break

        correct_ans = (q.answer or "").strip()
        q_type = q.quiz_type or official_quiz.quiz_type

        is_corr = False
        feedback = ""

        if q_type in ("Multiple Choice", "True or False"):
            is_corr = user_ans.strip().lower() == correct_ans.strip().lower()
            feedback = "Correct choice verified." if is_corr else f"Correct: {correct_ans}"
        elif not user_ans:
            is_corr = False
            feedback = "No answer submitted."
        elif q_type == "Identification":
            is_corr = user_ans.strip().lower() == correct_ans.strip().lower()
            if not is_corr:
                res = await grade_open_answer(q.question_text, correct_ans, user_ans, q_type)
                is_corr = res["is_correct"]
                feedback = res["feedback"]
            else:
                feedback = "Exact term match verified."
        else:
            res = await grade_open_answer(q.question_text, correct_ans, user_ans, q_type)
            is_corr = res["is_correct"]
            feedback = res["feedback"]

        if is_corr:
            calculated_score += 1.0

        verified_answers.append({
            "question": q.question_text,
            "user_answer": user_ans,
            "correct_answer": correct_ans,
            "is_correct": is_corr,
            "ai_feedback": feedback,
        })

    tab_switch_events = (
        submission_req.tab_switch_events
        if official_quiz.question_time_limit_seconds is not None
        else []
    )
    adjusted_score, percentage, integrity_penalty_points = apply_tab_switch_penalty(
        calculated_score,
        total_q,
        len(tab_switch_events),
    )

    new_sub = Submission(
        student_name=current_user.full_name or current_user.name or current_user.email.split("@")[0],
        student_email=current_user.email,
        quiz_id=submission_req.quiz_id,
        topic=official_quiz.topic,
        score=adjusted_score,
        raw_score=adjusted_score,
        ai_score=calculated_score,
        total_questions=total_q,
        percentage=percentage,
        tab_switch_events=[event.isoformat() for event in tab_switch_events],
        integrity_penalty_points=integrity_penalty_points,
        answers=verified_answers
    )
    
    try:
        db.add(new_sub)
        await db.flush()

        now_utc = datetime.now(timezone.utc)
        if submission_req.attempt_id is not None:
            claim_result = await db.execute(
                update(QuizAttempt)
                .where(
                    QuizAttempt.id == submission_req.attempt_id,
                    QuizAttempt.student_id == current_user.id,
                    QuizAttempt.quiz_id == official_quiz.id,
                    QuizAttempt.status == "in_progress",
                )
                .values(
                    status="completed",
                    completed_at=now_utc,
                    submission_id=new_sub.id,
                )
            )
            if claim_result.rowcount != 1:
                await db.rollback()
                raise HTTPException(
                    status_code=403,
                    detail="This attempt is no longer valid. Start the assessment again.",
                )
        elif current_user.role.upper() == "STUDENT" and current_user.id is not None:
            await db.execute(
                update(QuizAttempt)
                .where(
                    QuizAttempt.quiz_id == official_quiz.id,
                    QuizAttempt.student_id == current_user.id,
                    QuizAttempt.status == "in_progress",
                )
                .values(
                    status="completed",
                    completed_at=now_utc,
                    submission_id=new_sub.id,
                )
            )

        item_keys = [f"quiz:{official_quiz.id}:question:{question.id}" for question in official_questions]
        if item_keys:
            existing_keys_result = await db.execute(
                select(ReviewItem.item_key).where(
                    ReviewItem.user_email == current_user.email,
                    ReviewItem.item_key.in_(item_keys),
                )
            )
            existing_keys = set(existing_keys_result.scalars().all())
            for key in item_keys:
                if key not in existing_keys:
                    db.add(ReviewItem(user_email=current_user.email, item_key=key))

        await db.commit()
        await db.refresh(new_sub)
    except HTTPException:
        raise
    except Exception:
        await db.rollback()
        raise

    return {
        "message": "Quiz submitted and evaluated successfully.",
        "status": "ok",
        "score": adjusted_score,
        "total_questions": total_q,
        "percentage": percentage,
        "tab_switch_count": len(tab_switch_events),
        "integrity_penalty_points": integrity_penalty_points,
        "answers": verified_answers,
        "submission": new_sub
    }


@router.get("/progress")
async def get_student_progress(
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    if current_user.role.upper() != "STUDENT":
        raise HTTPException(
            status_code=403,
            detail="Student progress is available only for student accounts.",
        )

    submissions = (
        await db.execute(
            select(Submission)
            .where(Submission.student_email == current_user.email)
            .order_by(Submission.created_at.asc())
        )
    ).scalars().all()
    review_items = (
        await db.execute(
            select(ReviewItem).where(ReviewItem.user_email == current_user.email)
        )
    ).scalars().all()

    topics: dict[str, dict[str, float | int | str | None]] = defaultdict(
        lambda: {
            "attempts": 0,
            "average_percentage": 0.0,
            "best_percentage": 0.0,
            "last_percentage": 0.0,
            "last_completed_at": None,
        }
    )
    for submission in submissions:
        topic = submission.topic.strip() or "Untitled assessment"
        progress = topics[topic]
        progress["attempts"] = int(progress["attempts"]) + 1
        progress["average_percentage"] = float(progress["average_percentage"]) + float(submission.percentage)
        progress["best_percentage"] = max(float(progress["best_percentage"]), float(submission.percentage))
        progress["last_percentage"] = float(submission.percentage)
        progress["last_completed_at"] = submission.created_at

    topic_progress = []
    for topic, progress in topics.items():
        attempts = int(progress["attempts"])
        average = round(float(progress["average_percentage"]) / attempts, 1)
        topic_progress.append(
            {
                "topic": topic,
                "attempts": attempts,
                "average_percentage": average,
                "best_percentage": round(float(progress["best_percentage"]), 1),
                "last_percentage": round(float(progress["last_percentage"]), 1),
                "last_completed_at": progress["last_completed_at"],
                "mastery": (
                    "Mastered" if average >= 85
                    else "Developing" if average >= 70
                    else "Needs review"
                ),
            }
        )
    topic_progress.sort(key=lambda item: (item["average_percentage"], item["topic"]))

    study_dates = {
        _as_utc(submission.created_at).date()
        for submission in submissions
        if submission.created_at
    }
    streak = 0
    cursor = datetime.now(timezone.utc).date()
    while cursor in study_dates:
        streak += 1
        cursor -= timedelta(days=1)

    now = datetime.now(timezone.utc)
    due_reviews = sum(
        1
        for item in review_items
        if _as_utc(item.next_review_at) is None
        or _as_utc(item.next_review_at) <= now
    )
    reviewed_items = sum(1 for item in review_items if item.last_reviewed_at is not None)
    mastered_items = sum(1 for item in review_items if item.repetitions >= 3)
    retention = round(
        (mastered_items / len(review_items)) * 100, 1
    ) if review_items else 0.0
    recommendations = [
        {
            "topic": item["topic"],
            "reason": f"Average score is {item['average_percentage']:.1f}%. Revisit this topic before your next assessment.",
        }
        for item in topic_progress
        if item["average_percentage"] < 75
    ][:3]

    return {
        "summary": {
            "assessments_completed": len(submissions),
            "topics_started": len(topic_progress),
            "average_percentage": round(
                sum(float(item.percentage) for item in submissions) / len(submissions), 1
            ) if submissions else 0.0,
            "study_streak_days": streak,
        },
        "srs": {
            "total_items": len(review_items),
            "due_reviews": due_reviews,
            "reviewed_items": reviewed_items,
            "mastered_items": mastered_items,
            "retention_percentage": retention,
        },
        "topics": topic_progress,
        "recommendations": recommendations,
    }


@router.get("/grades")
async def get_grades(
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user)
):
    # get_submissions_by_role expects a lowercase role ("teacher"), but roles are
    # stored uppercase and returned as-is by require_teacher, so teachers would
    # silently fall into the student-only branch. Normalize at the boundary.
    submissions = await get_submissions_by_role(db, (current_user.role or "").lower(), current_user.email)
    return {
        "submissions": [
            {**sub.model_dump(), "final_score": sub.final_score}
            for sub in submissions
        ]
    }


@router.delete("/grades/{submission_id}")
async def delete_grade_endpoint(
    submission_id: int,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_teacher)
):
    submission = await get_submission_by_id(db, submission_id)
    if not submission:
        raise HTTPException(status_code=404, detail="Submission not found")

    quiz = await get_quiz_by_id(db, submission.quiz_id)
    if not quiz:
        raise HTTPException(status_code=404, detail="Assessment not found")
    if not quiz.created_by_email or quiz.created_by_email.lower() != current_user.email.lower():
        raise HTTPException(status_code=403, detail="You can only delete submissions for your own assessments.")

    success = await delete_submission(db, submission_id)
    if not success:
        raise HTTPException(status_code=404, detail="Submission not found")
        
    return {"message": "Submission deleted successfully", "id": submission_id}
