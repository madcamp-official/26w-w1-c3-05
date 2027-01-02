import pytest
from pydantic import ValidationError

from app.core.constants import Difficulty, Instrument, Judgment, Mode
from app.schemas.scoring import ChartMetadata, ScoreCalculationRequest
from app.services.scoring_service import (
    INITIAL_GAUGE,
    ScoringValidationError,
    calculate_score,
    grade_from_score,
    score_from_weight,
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
    assert result.score == 81_000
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
    ("score", "expected"),
    [
        (100_000, "S"), (95_000, "S"), (94_999, "A"), (90_000, "A"),
        (89_999, "B"), (80_000, "B"), (79_999, "C"), (70_000, "C"),
        (69_999, "D"), (60_000, "D"), (59_999, "F"), (0, "F"),
    ],
)
def test_grade_boundaries(score, expected):
    assert grade_from_score(score).value == expected


def test_functional_spec_example():
    """기능명세서 세부 정책 2의 예시: 음표 300개, 96,200점."""
    weight = 270 * 100 + 22 * 80 + 2 * 50
    assert score_from_weight(weight, 300) == 96_200
    assert grade_from_score(96_200).value == "S"


def test_score_rounds_half_up_once():
    assert score_from_weight(100, 3) == 33_333
    assert score_from_weight(200, 3) == 66_667
    assert score_from_weight(100, 32) == 3_125
    assert score_from_weight(100, 64) == 1_563  # 1562.5


def test_initial_gauge_policy():
    assert INITIAL_GAUGE == 70


@pytest.mark.parametrize("difficulty", list(Difficulty))
def test_gauge_is_same_for_all_difficulties(chart, difficulty):
    chart.difficulty = difficulty
    events = [Judgment.PERFECT, Judgment.GREAT, Judgment.WRONG, "EXTRA", Judgment.MISS] + [Judgment.GOOD] * 6
    result = calculate_score(request_for(chart, events))
    assert result.result == "CLEAR"
    assert result.final_gauge == 53
    assert result.extra_hits == 1
    assert result.judged_count == 10


def test_ordered_extra_events_match_frontend_record(chart):
    chart.total_notes = 3
    events = [Judgment.PERFECT, "EXTRA", Judgment.MISS, "EXTRA", Judgment.PERFECT]
    result = calculate_score(request_for(chart, events))
    assert (result.result, result.score, result.final_gauge, result.max_combo, result.extra_hits) == (
        "CLEAR", 66_667, 60, 1, 2,
    )
    with pytest.raises(ScoringValidationError, match="last note"):
        calculate_score(request_for(chart, events + ["EXTRA"]))


def test_extra_events_stop_at_game_over(chart):
    events = [Judgment.PERFECT] + ["EXTRA"] * 36
    result = calculate_score(request_for(chart, events))
    assert result.result == "GAME_OVER" and result.extra_hits == 36
    with pytest.raises(ScoringValidationError, match="GAME_OVER"):
        calculate_score(request_for(chart, events + ["EXTRA"]))
