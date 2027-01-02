"""Resolve server-owned metadata before passing validated plays to the scorer."""

from collections.abc import Iterable
from pathlib import Path
from typing import Protocol

from pydantic import TypeAdapter

from app.core.constants import Mode
from app.schemas.live_play import LivePlay
from app.schemas.scoring import ChartMetadata, ScoreCalculationRequest, ScoreCalculationResult
from app.services.scoring_service import ScoringValidationError, calculate_score


class ChartCatalog:
    """Register immutable chart versions without depending on game assets."""

    def __init__(self, charts: Iterable[ChartMetadata] = ()) -> None:
        self._charts: dict[str, ChartMetadata] = {}
        for chart in charts:
            if chart.chart_id in self._charts:
                raise ValueError(f"Duplicate chart_id: {chart.chart_id}")
            self._charts[chart.chart_id] = chart.model_copy()

    @classmethod
    def from_file(cls, path: Path) -> "ChartCatalog":
        """Load a server-configured JSON array of metadata when available."""
        return cls(TypeAdapter(list[ChartMetadata]).validate_json(path.read_bytes()))

    def get(self, chart_id: str) -> ChartMetadata:
        chart = self._charts.get(chart_id)
        if chart is None:
            raise ScoringValidationError("Unknown chart_id")
        return chart.model_copy()


class Catalog(Protocol):
    def get(self, chart_id: str) -> ChartMetadata: ...


def score_live_play(play: LivePlay, catalog: Catalog) -> ScoreCalculationResult:
    if play.mode != Mode.LIVE:
        raise ScoringValidationError("Only LIVE plays can be submitted.")
    chart = catalog.get(play.chart_id)
    if sum(j != "EXTRA" for j in play.judgments) > chart.total_notes:
        raise ScoringValidationError("Judgment count exceeds chart note count.")
    return calculate_score(
        ScoreCalculationRequest(
            mode=play.mode,
            instrument=play.instrument,
            difficulty=play.difficulty,
            chart=chart,
            judgments=play.judgments,
        )
    )
