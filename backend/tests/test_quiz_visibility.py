import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from app.crud.crud_quiz import (
    quiz_availability_status,
    quiz_is_assigned_to_student_or_class,
    quiz_is_visible_to_student,
)


class QuizVisibilityTests(unittest.TestCase):
    def test_class_assignment_is_visible_to_member(self):
        quiz = SimpleNamespace(
            is_assigned=True,
            assigned_student_emails=[],
            classroom_id="class-1",
            available_from=None,
            due_at=None,
        )

        self.assertTrue(
            quiz_is_assigned_to_student_or_class(
                quiz, "student@cvsu.edu.ph", {"class-1"}
            )
        )
        self.assertTrue(
            quiz_is_visible_to_student(
                quiz, "student@cvsu.edu.ph", {"class-1"}
            )
        )

    def test_future_direct_assignment_is_listable_but_not_open(self):
        now = datetime(2026, 12, 1, tzinfo=timezone.utc)
        quiz = SimpleNamespace(
            is_assigned=True,
            assigned_student_emails=["STUDENT@CVSU.EDU.PH"],
            classroom_id=None,
            available_from=now + timedelta(hours=1),
            due_at=None,
        )

        self.assertTrue(
            quiz_is_assigned_to_student_or_class(quiz, "student@cvsu.edu.ph")
        )
        self.assertEqual(quiz_availability_status(quiz, now), "upcoming")
        self.assertFalse(
            quiz_is_visible_to_student(quiz, "student@cvsu.edu.ph")
        )


if __name__ == "__main__":
    unittest.main()
