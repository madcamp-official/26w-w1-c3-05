import pytest
from pydantic import ValidationError

from app.core.constants import Difficulty, Instrument, Judgment, Mode
from app.schemas.scoring import ChartMetadata, ScoreCalculationRequest
from app.services.scoring_service import (
    INITIAL_GAUGE,
    ScoringValidationError,
    calculate_score,
    grade_from_accuracy,
)


@pytest.fixture
def chart():
    return ChartMetadata(
        chart_id="test-normal-v1",
        difficulty=Difficulty.NORMAL,
        instrument=Instrument.VIOLIN,
        total_notes=10,
    )


def request_for(chart, judgments, **changes):
    values = {
        "mode": Mode.LIVE,
        "instrument": chart.instrument,
        "difficulty": chart.difficulty,
        "chart": chart,
        "judgments": judgments,
    }
    values.update(changes)
    return ScoreCalculationRequest(**values)


def test_clear_score_accuracy_gauge_and_counts(chart):
    judgments = [
        Judgment.PERFECT, Judgment.PERFECT, Judgment.PERFECT,
        Judgment.PERFECT, Judgment.PERFECT, Judgment.PERFECT,
        Judgment.GREAT, Judgment.GREAT, Judgment.GOOD, Judgment.WRONG,
    ]
    result = calculate_score(request_for(chart, judgments))

    assert result.result == "CLEAR"
    assert result.score == 810
    assert result.accuracy == 81.0
    assert result.grade == "B"
    assert result.final_gauge == 76
    assert result.max_combo == 9
    assert result.judged_count == result.total_notes == 10
    assert result.counts.PERFECT == 6
    assert result.counts.GREAT == 2
    assert result.counts.GOOD == 1
    assert result.counts.WRONG == 1
    assert result.counts.MISS == 0


def test_miss_and_wrong_reset_combo(chart):
    judgments = [
        Judgment.PERFECT, Judgment.PERFECT, Judgment.WRONG,
        Judgment.GREAT, Judgment.MISS, Judgment.GOOD,
        Judgment.PERFECT, Judgment.PERFECT, Judgment.PERFECT,
        Judgment.PERFECT,
    ]
    result = calculate_score(request_for(chart, judgments))
    assert result.max_combo == 5


def test_game_over_stops_at_zero_gauge(chart):
    judgments = [Judgment.WRONG] * 9
    result = calculate_score(request_for(chart, judgments))
    assert result.result == "GAME_OVER"
    assert result.final_gauge == 0
    assert result.judged_count == 9
    assert result.score == 0
    assert result.accuracy == 0
    assert result.grade == "F"


def test_clear_requires_all_notes_if_gauge_remains(chart):
    with pytest.raises(ScoringValidationError, match="every chart note"):
        calculate_score(request_for(chart, [Judgment.PERFECT] * 9))


def test_reject_more_judgments_than_chart_notes(chart):
    with pytest.raises(ValidationError):
        request_for(chart, [Judgment.PERFECT] * 11)


def test_reject_chart_instrument_mismatch(chart):
    with pytest.raises(ScoringValidationError, match="Instrument"):
        calculate_score(
            request_for(chart, [Judgment.PERFECT] * 10, instrument=Instrument.FLUTE)
        )


def test_reject_chart_difficulty_mismatch(chart):
    with pytest.raises(ScoringValidationError, match="Difficulty"):
        calculate_score(
            request_for(chart, [Judgment.PERFECT] * 10, difficulty=Difficulty.HARD)
        )


def test_reject_practice_mode(chart):
    with pytest.raises(ScoringValidationError, match="LIVE"):
        calculate_score(
            request_for(chart, [Judgment.PERFECT] * 10, mode=Mode.PRACTICE)
        )


def test_gauge_is_capped_at_100(chart):
    result = calculate_score(request_for(chart, [Judgment.PERFECT] * 10))
    assert result.final_gauge == 90


@pytest.mark.parametrize(
    ("accuracy", "expected"),
    [
        (95, "S"), (94.99, "A"), (90, "A"), (89.99, "B"),
        (80, "B"), (79.99, "C"), (70, "C"), (69.99, "D"),
        (60, "D"), (59.99, "F"), (0, "F"),
    ],
)
def test_grade_boundaries(accuracy, expected):
    assert grade_from_accuracy(accuracy).value == expected


def test_initial_gauge_policy():
    assert INITIAL_GAUGE == 70
