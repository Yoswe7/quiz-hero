TAB_SWITCH_PENALTY_PERCENTAGE_POINTS = 5.0


def apply_tab_switch_penalty(
    score: float,
    total_questions: int,
    event_count: int,
) -> tuple[float, float, float]:
    raw_percentage = round(score / total_questions * 100, 2)
    penalty_points = min(
        event_count * TAB_SWITCH_PENALTY_PERCENTAGE_POINTS,
        raw_percentage,
    )
    adjusted_score = max(0.0, score - (penalty_points / 100 * total_questions))
    percentage = round(adjusted_score / total_questions * 100, 2)
    return adjusted_score, percentage, round(penalty_points, 2)
