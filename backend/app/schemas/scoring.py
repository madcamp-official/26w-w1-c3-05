from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.constants import Difficulty, Instrument, Judgment, JudgmentEvent, Mode


class StrictSchema(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class ChartMetadata(StrictSchema):
    """Server-owned metadata for one immutable chart version."""

    chart_id: str = Field(min_length=1, max_length=100)
    difficulty: Difficulty
    instrument: Instrument
    total_notes: int = Field(gt=0)

    @field_validator("chart_id")
    @classmethod
    def strip_chart_id(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("chart_id must not be blank")
        return value


class ScoreCalculationRequest(StrictSchema):
    """Validated inputs used by the scoring service."""

    mode: Mode = Mode.LIVE
    instrument: Instrument
    difficulty: Difficulty
    chart: ChartMetadata
    judgments: list[JudgmentEvent] = Field(min_length=1, max_length=50000)

    @field_validator("judgments")
    @classmethod
    def reject_empty_judgments(cls, value: list[JudgmentEvent]) -> list[JudgmentEvent]:
        if not value:
            raise ValueError("judgments must not be empty")
        return value

    @field_validator("judgments")
    @classmethod
    def validate_judgment_count_against_chart(
        cls, value: list[JudgmentEvent], info
    ) -> list[JudgmentEvent]:
        chart = info.data.get("chart")
        if chart is not None and sum(j != "EXTRA" for j in value) > chart.total_notes:
            raise ValueError("judgment count exceeds the chart note count")
        return value


class JudgmentCounts(BaseModel):
    model_config = ConfigDict(extra="forbid")

    PERFECT: int = 0
    GREAT: int = 0
    GOOD: int = 0
    WRONG: int = 0
    MISS: int = 0


class ScoreCalculationResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    chart_id: str
    instrument: Instrument
    difficulty: Difficulty
    result: str
    score: int
    accuracy: float
    grade: str
    max_combo: int
    final_gauge: int
    extra_hits: int = 0
    judged_count: int
    total_notes: int
    counts: JudgmentCounts
