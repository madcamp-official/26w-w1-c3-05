"""Input boundary for API-04. Chart details and scores belong to the server."""

from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.constants import Difficulty, Instrument, Judgment, JudgmentEvent, Mode


class LivePlay(BaseModel):
    model_config = ConfigDict(extra="forbid")

    play_id: UUID
    mode: Mode
    instrument: Instrument
    difficulty: Difficulty
    chart_id: str = Field(min_length=1, max_length=100)
    judgments: list[JudgmentEvent] = Field(min_length=1, max_length=50000)

    @field_validator("chart_id")
    @classmethod
    def validate_id(cls, value: str) -> str:
        if value != value.strip():
            raise ValueError("chart_id cannot contain surrounding whitespace")
        return value
