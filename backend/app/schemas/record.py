from datetime import datetime
from uuid import UUID

from pydantic import BaseModel

from app.core.constants import Difficulty, GameResult, Grade, Instrument
from app.schemas.scoring import JudgmentCounts


class RecordPublic(BaseModel):
    record_id: UUID
    play_id: UUID
    instrument: Instrument
    difficulty: Difficulty
    chart_id: str
    result: GameResult
    score: int
    accuracy: float
    grade: Grade
    max_combo: int
    final_gauge: int
    counts: JudgmentCounts
    played_at: datetime


class SaveRecordResponse(BaseModel):
    record: RecordPublic
    is_new_best: bool
    is_new_instrument_best: bool
    previous_best_score: int | None
    previous_instrument_best_score: int | None


class RecordsPage(BaseModel):
    items: list[RecordPublic]
    page: int
    size: int
    total: int


class BestResponse(BaseModel):
    best: RecordPublic | None
