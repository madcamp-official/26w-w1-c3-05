from collections import Counter

from app.core.constants import Difficulty, GameResult, Grade, Judgment
from app.schemas.scoring import (
    ChartMetadata,
    JudgmentCounts,
    ScoreCalculationResult,
    ScoreCalculationRequest,
)


INITIAL_GAUGE = 70
MIN_GAUGE = 0
MAX_GAUGE = 100

MAX_SCORE = 100_000
# Percent of a note's share of MAX_SCORE.
SCORE_WEIGHT = {
    Judgment.PERFECT: 100,
    Judgment.GREAT: 80,
    Judgment.GOOD: 50,
    Judgment.WRONG: 0,
    Judgment.MISS: 0,
}

# Store gauge in quarter-points so 0.25 changes are exact.
GAUGE_DELTA = {
    Difficulty.EASY:   {"PERFECT": 8, "GREAT": 4, "GOOD": 0, "WRONG": -32, "MISS": -40, "EXTRA": -8},
    Difficulty.NORMAL: {"PERFECT": 4, "GREAT": 2, "GOOD": 0, "WRONG": -20, "MISS": -24, "EXTRA": -6},
    Difficulty.HARD:   {"PERFECT": 2, "GREAT": 1, "GOOD": 0, "WRONG": -12, "MISS": -16, "EXTRA": -4},
}


class ScoringValidationError(ValueError):
    """Raised when a submitted play cannot represent a valid chart run."""


def score_from_weight(weight: int, total_notes: int) -> int:
    """Scale the summed note weights to MAX_SCORE, rounding half up only once."""
    full = total_notes * 100
    return (2 * MAX_SCORE * weight + full) // (2 * full)


def grade_from_score(score: int) -> Grade:
    if score >= 95_000:
        return Grade.S
    if score >= 90_000:
        return Grade.A
    if score >= 80_000:
        return Grade.B
    if score >= 70_000:
        return Grade.C
    if score >= 60_000:
        return Grade.D
    return Grade.F


def calculate_score(request: ScoreCalculationRequest) -> ScoreCalculationResult:
    """Recalculate score, gauge, combo and result from ordered judgments."""
    if request.mode.value != "LIVE":
        raise ScoringValidationError("Only LIVE plays can be scored and saved.")

    chart: ChartMetadata = request.chart
    if request.instrument != chart.instrument:
        raise ScoringValidationError("Instrument does not match chart metadata.")
    if request.difficulty != chart.difficulty:
        raise ScoringValidationError("Difficulty does not match chart metadata.")
    if sum(j != "EXTRA" for j in request.judgments) > chart.total_notes:
        raise ScoringValidationError("Judgment count exceeds chart note count.")

    gauge = INITIAL_GAUGE * 4
    extra_hits = 0
    weight = 0
    combo = 0
    max_combo = 0
    counts = Counter({judgment.value: 0 for judgment in Judgment})
    judged_count = 0
    game_over = False

    for judgment in request.judgments:
        if game_over:
            raise ScoringValidationError("Judgments cannot continue after GAME_OVER.")

        if judged_count == chart.total_notes:
            raise ScoringValidationError("Events cannot continue after the last note.")
        gauge = max(MIN_GAUGE, min(MAX_GAUGE * 4, gauge + GAUGE_DELTA[request.difficulty][judgment]))
        if judgment == "EXTRA":
            extra_hits += 1
            game_over = gauge == MIN_GAUGE
            continue
        judged_count += 1
        counts[judgment.value] += 1
        weight += SCORE_WEIGHT[judgment]

        if judgment in (Judgment.PERFECT, Judgment.GREAT, Judgment.GOOD):
            combo += 1
            max_combo = max(max_combo, combo)
        else:
            combo = 0

        if gauge == MIN_GAUGE:
            game_over = True

    if not game_over and judged_count != chart.total_notes:
        raise ScoringValidationError(
            "A play must judge every chart note unless the gauge reaches zero."
        )

    result = GameResult.GAME_OVER if game_over else GameResult.CLEAR
    # Notes left unplayed after a game over still count toward the total.
    score = score_from_weight(weight, chart.total_notes)

    return ScoreCalculationResult(
        chart_id=chart.chart_id,
        instrument=request.instrument,
        difficulty=request.difficulty,
        result=result.value,
        score=score,
        accuracy=score / 1000,
        grade=grade_from_score(score).value,
        max_combo=max_combo,
        final_gauge=0 if game_over else max(1, (gauge + 2) // 4),
        extra_hits=extra_hits,
        judged_count=judged_count,
        total_notes=chart.total_notes,
        counts=JudgmentCounts(**dict(counts)),
    )
