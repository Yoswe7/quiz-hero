import unittest

from app.services.assessment_integrity import apply_tab_switch_penalty


class AssessmentIntegrityTests(unittest.TestCase):
    def test_deducts_five_percentage_points_per_event(self):
        score, percentage, penalty = apply_tab_switch_penalty(8, 10, 2)

        self.assertEqual(score, 7.0)
        self.assertEqual(percentage, 70.0)
        self.assertEqual(penalty, 10.0)

    def test_penalty_is_capped_at_zero_score(self):
        score, percentage, penalty = apply_tab_switch_penalty(1, 10, 5)

        self.assertEqual(score, 0.0)
        self.assertEqual(percentage, 0.0)
        self.assertEqual(penalty, 10.0)

    def test_no_events_leave_score_unchanged(self):
        score, percentage, penalty = apply_tab_switch_penalty(3, 4, 0)

        self.assertEqual(score, 3.0)
        self.assertEqual(percentage, 75.0)
        self.assertEqual(penalty, 0.0)


if __name__ == "__main__":
    unittest.main()
