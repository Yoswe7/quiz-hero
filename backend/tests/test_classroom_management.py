import unittest
from fastapi import HTTPException
from sqlmodel import SQLModel, select
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.orm import sessionmaker

from app.models import Classroom, ClassroomMembership, Quiz, Question, User, QuizAttempt
from app.models.submission import Submission
from app.schemas.quiz import QuizSubmissionRequest
from app.crud.crud_quiz import (
    get_or_create_in_progress_attempt,
    get_student_class_ids,
    move_quiz_to_classroom,
    soft_delete_classroom,
)
from app.api.v1.grades import submit_quiz


class ClassroomManagementTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
        self.session_factory = sessionmaker(
            self.engine, class_=AsyncSession, expire_on_commit=False
        )
        async with self.engine.begin() as conn:
            await conn.run_sync(SQLModel.metadata.create_all)

        async with self.session_factory() as db:
            teacher = User(email="teacher@cvsu.edu.ph", role="TEACHER", name="Teacher")
            student = User(email="student@cvsu.edu.ph", role="STUDENT", name="Student")
            db.add_all([teacher, student])
            await db.commit()

            classroom = Classroom(
                id="cls1",
                name="CS101",
                invite_code="INVITE1",
                created_by_email=teacher.email,
                is_active=True,
            )
            db.add(classroom)
            await db.commit()

            membership = ClassroomMembership(
                classroom_id=classroom.id,
                student_email=student.email,
            )
            db.add(membership)
            await db.commit()

            quiz = Quiz(
                id="quiz1",
                topic="Algebra",
                quiz_type="Multiple Choice",
                question_count=1,
                created_by_email=teacher.email,
                classroom_id=classroom.id,
                review_status="published",
                allow_retakes=True,
            )
            db.add(quiz)
            await db.commit()

            question = Question(
                quiz_id=quiz.id,
                question_text="2+2?",
                quiz_type="Multiple Choice",
                answer="4",
                order_index=0,
            )
            db.add(question)
            await db.commit()

            self.teacher_email = teacher.email
            self.student_email = student.email
            self.classroom_id = classroom.id
            self.quiz_id = quiz.id
            self.question_text = question.question_text

    async def asyncTearDown(self):
        await self.engine.dispose()

    async def test_move_quiz_into_and_out_of_class(self):
        async with self.session_factory() as db:
            updated = await move_quiz_to_classroom(db, self.quiz_id, self.classroom_id)
            self.assertEqual(updated.classroom_id, self.classroom_id)

            detached = await move_quiz_to_classroom(db, self.quiz_id, None)
            self.assertIsNone(detached.classroom_id)

    async def test_soft_delete_classroom_is_atomic(self):
        async with self.session_factory() as db:
            detached = await soft_delete_classroom(db, self.classroom_id)
            self.assertEqual(detached, 1)

            classroom_result = await db.execute(
                select(Classroom).where(Classroom.id == self.classroom_id)
            )
            classroom = classroom_result.scalar_one_or_none()
            self.assertFalse(classroom.is_active)

            quiz_result = await db.execute(
                select(Quiz).where(Quiz.id == self.quiz_id)
            )
            quiz = quiz_result.scalar_one_or_none()
            self.assertIsNone(quiz.classroom_id)

            member_result = await db.execute(
                select(ClassroomMembership).where(
                    ClassroomMembership.classroom_id == self.classroom_id
                )
            )
            self.assertEqual(len(member_result.scalars().all()), 0)

            active_ids = await get_student_class_ids(db, self.student_email)
            self.assertNotIn(self.classroom_id, active_ids)

            self.assertIsNone(await soft_delete_classroom(db, self.classroom_id))

    async def test_in_progress_attempt_submits_after_detach(self):
        async with self.session_factory() as db:
            student = (await db.execute(
                select(User).where(User.email == self.student_email)
            )).scalar_one()

            attempt = await get_or_create_in_progress_attempt(
                db, self.quiz_id, self.student_email, student_id=student.id
            )
            self.assertEqual(attempt.status, "in_progress")

            await move_quiz_to_classroom(db, self.quiz_id, None)

            req = QuizSubmissionRequest(
                quiz_id=self.quiz_id,
                topic="Algebra",
                answers=[{"question": self.question_text, "user_answer": "4"}],
                attempt_id=attempt.id,
            )
            result = await submit_quiz(
                submission_req=req,
                db=db,
                current_user=student,
                _rate_limit=None,
                _ai_limit=None,
            )
            self.assertEqual(result["status"], "ok")
            self.assertEqual(result["score"], 1.0)

            refreshed = await db.get(QuizAttempt, attempt.id)
            self.assertEqual(refreshed.status, "completed")
            self.assertEqual(refreshed.submission_id, result["submission"].id)

    async def test_in_progress_attempt_submits_after_class_deletion(self):
        async with self.session_factory() as db:
            student = (await db.execute(
                select(User).where(User.email == self.student_email)
            )).scalar_one()

            attempt = await get_or_create_in_progress_attempt(
                db, self.quiz_id, self.student_email, student_id=student.id
            )

            await soft_delete_classroom(db, self.classroom_id)

            req = QuizSubmissionRequest(
                quiz_id=self.quiz_id,
                topic="Algebra",
                answers=[{"question": self.question_text, "user_answer": "4"}],
                attempt_id=attempt.id,
            )
            result = await submit_quiz(
                submission_req=req,
                db=db,
                current_user=student,
                _rate_limit=None,
                _ai_limit=None,
            )
            self.assertEqual(result["status"], "ok")

    async def test_completed_attempt_id_cannot_be_replayed(self):
        async with self.session_factory() as db:
            student = (await db.execute(
                select(User).where(User.email == self.student_email)
            )).scalar_one()

            attempt = await get_or_create_in_progress_attempt(
                db, self.quiz_id, self.student_email, student_id=student.id
            )

            req = QuizSubmissionRequest(
                quiz_id=self.quiz_id,
                topic="Algebra",
                answers=[{"question": self.question_text, "user_answer": "4"}],
                attempt_id=attempt.id,
            )
            first = await submit_quiz(
                submission_req=req,
                db=db,
                current_user=student,
                _rate_limit=None,
                _ai_limit=None,
            )
            self.assertEqual(first["status"], "ok")

            with self.assertRaises(HTTPException) as ctx:
                await submit_quiz(
                    submission_req=req,
                    db=db,
                    current_user=student,
                    _rate_limit=None,
                    _ai_limit=None,
                )
            self.assertEqual(ctx.exception.status_code, 403)

            submissions = (await db.execute(
                select(Submission).where(Submission.quiz_id == self.quiz_id)
            )).scalars().all()
            self.assertEqual(len(submissions), 1)


if __name__ == "__main__":
    unittest.main()
