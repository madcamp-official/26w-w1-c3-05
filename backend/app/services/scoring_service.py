from collections import Counter
from decimal import Decimal, ROUND_HALF_UP

from app.core.constants import GameResult, Grade, Judgment
from app.schemas.scoring import (
    ChartMetadata,
    JudgmentCounts,
    ScoreCalculationResult,
    ScoreCalculationRequest,
)


INITIAL_GAUGE = 70
MIN_GAUGE = 0
MAX_GAUGE = 100

SCORE_POINTS = {
    Judgment.PERFECT: 100,
    Judgment.GREAT: 80,
    Judgment.GOOD: 50,
    Judgment.WRONG: 0,
    Judgment.MISS: 0,
}

GAUGE_DELTA = {
    Judgment.PERFECT: 2,
    Judgment.GREAT: 1,
    Judgment.GOOD: 0,
    Judgment.WRONG: -8,
    Judgment.MISS: -10,
}


class ScoringValidationError(ValueError):
    """Raised when a submitted play cannot represent a valid chart run."""


def grade_from_accuracy(accuracy: float) -> Grade:
    if accuracy >= 95:
        return Grade.S
    if accuracy >= 90:
        return Grade.A
    if accuracy >= 80:
        return Grade.B
    if accuracy >= 70:
        return Grade.C
    if accuracy >= 60:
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
    if len(request.judgments) > chart.total_notes:
        raise ScoringValidationError("Judgment count exceeds chart note count.")

    gauge = INITIAL_GAUGE
    score = 0
    combo = 0
    max_combo = 0
    counts = Counter({judgment.value: 0 for judgment in Judgment})
    judged_count = 0
    game_over = False

    for judgment in request.judgments:
        if game_over:
            raise ScoringValidationError("Judgments cannot continue after GAME_OVER.")

        judged_count += 1
        counts[judgment.value] += 1
        score += SCORE_POINTS[judgment]
        gauge = max(MIN_GAUGE, min(MAX_GAUGE, gauge + GAUGE_DELTA[judgment]))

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
    accuracy_decimal = Decimal(score) / Decimal(judged_count)
    accuracy = float(
        accuracy_decimal.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    )

    return ScoreCalculationResult(
        chart_id=chart.chart_id,
        instrument=request.instrument,
        difficulty=request.difficulty,
        result=result.value,
        score=score,
        accuracy=accuracy,
        grade=grade_from_accuracy(accuracy).value,
        max_combo=max_combo,
        final_gauge=gauge,
        judged_count=judged_count,
        total_notes=chart.total_notes,
        counts=JudgmentCounts(**dict(counts)),
    )
