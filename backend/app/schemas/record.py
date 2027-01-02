from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.core.constants import Difficulty, GameResult, Grade, Instrument
from app.schemas.scoring import JudgmentCounts


class RecordPublic(BaseModel):
    record_id: UUID
    play_id: UUID
    instrument: Instrument
    difficulty: Difficulty
    song_id: str
    chart_id: str
    result: GameResult
    score: int
    accuracy: float
    grade: Grade
    max_combo: int
    final_gauge: int
    counts: JudgmentCounts
    extra_hits: int
    is_max_combo: bool
    is_perfect_play: bool
    played_at: datetime


class BestRecordPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    song_id: str
    instrument: Instrument
    difficulty: Difficulty
    best_record_id: UUID
    best_score: int
    best_combo: int
    is_max_combo: bool
    is_perfect_play: bool
    updated_at: datetime


class SaveRecordResponse(BaseModel):
    record: RecordPublic
    is_new_best: bool
    is_new_instrument_best: bool
    previous_best_score: int | None
    previous_instrument_best_score: int | None
    my_best: BestRecordPublic | None = None


class RecordsPage(BaseModel):
    items: list[RecordPublic]
    page: int
    size: int
    total: int


class BestResponse(BaseModel):
    best: RecordPublic | None


class BestRecordsResponse(BaseModel):
    items: list[BestRecordPublic]
