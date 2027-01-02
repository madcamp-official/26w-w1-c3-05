import json
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.core.constants import Difficulty, Instrument
from app.schemas.live_play import LivePlay
from app.schemas.scoring import ChartMetadata
from app.services.live_scoring import ChartCatalog, score_live_play
from app.services.scoring_service import ScoringValidationError


@pytest.fixture
def metadata():
    return ChartMetadata(chart_id="test", instrument=Instrument.PIANO,
                         difficulty=Difficulty.NORMAL, total_notes=10)


def data(**changes):
    return dict(play_id=str(uuid4()), mode="LIVE", chart_id="test", instrument="piano",
                difficulty="normal", judgments=["PERFECT"] * 10) | changes


@pytest.mark.parametrize("instrument", list(Instrument))
@pytest.mark.parametrize("difficulty", list(Difficulty))
def test_registered_play(instrument, difficulty, tmp_path):
    row = dict(chart_id="test", instrument=instrument.value, difficulty=difficulty.value)
    path = tmp_path / "metadata.json"
    path.write_text(json.dumps([dict(row, total_notes=10)]))
    play = LivePlay.model_validate_json(json.dumps(data(**row)))
    result = score_live_play(play, ChartCatalog.from_file(path))
    assert (result.result, result.grade, result.score) == ("CLEAR", "S", 100_000)
    assert result.accuracy == 100 and result.max_combo == 10


def test_unregistered():
    with pytest.raises(ScoringValidationError, match="Unknown"):
        score_live_play(LivePlay(**data()), ChartCatalog())


def test_duplicate(metadata):
    with pytest.raises(ValueError, match="Duplicate"):
        ChartCatalog([metadata, metadata])


def test_metadata_isolation(metadata):
    catalog = ChartCatalog([metadata])
    metadata.total_notes = 1
    catalog.get("test").total_notes = 2
    assert catalog.get("test").total_notes == 10


@pytest.mark.parametrize("change", [
    {"chart_id": " "}, {"play_id": "invalid"}, {"judgments": []},
    {"judgments": ["perfect"]}, {"judgments": [1]},
    {"chart": {}}, {"total_notes": 1}, {"score": 100}, {"extra_hits": 1},
])
def test_invalid_fields(change):
    with pytest.raises(ValidationError):
        LivePlay(**data(**change))


@pytest.mark.parametrize("change", [
    {"chart_id": "other"}, {"mode": "PRACTICE"}, {"instrument": "flute"},
    {"difficulty": "hard"}, {"judgments": ["GOOD"]}, {"judgments": ["MISS"] * 8},
    {"judgments": ["GOOD"] * 11},
])
def test_invalid_run(metadata, change):
    with pytest.raises(ScoringValidationError):
        score_live_play(LivePlay(**data(**change)), ChartCatalog([metadata]))


def test_early_game_over(metadata):
    play = LivePlay(**data(judgments=["PERFECT"] + ["MISS"] * 8 + ["EXTRA"] * 16))
    result = score_live_play(play, ChartCatalog([metadata]))
    assert result.result == "GAME_OVER" and result.final_gauge == 0
    assert result.score == 10_000 and result.accuracy == 10
    assert result.judged_count == 9 and result.total_notes == 10


def test_last_note_game_over(metadata):
    play = LivePlay(**data(judgments=["GOOD"] * 3 + ["EXTRA"] * 19 + ["MISS"] * 7))
    result = score_live_play(play, ChartCatalog([metadata]))
    assert result.result == "GAME_OVER"
    assert result.judged_count == result.total_notes


def test_gauge_capped_before_loss(metadata):
    metadata.total_notes = 41
    play = LivePlay(**data(judgments=["PERFECT"] * 40 + ["WRONG"]))
    result = score_live_play(play, ChartCatalog([metadata]))
    assert result.final_gauge == 95 and result.max_combo == 40
