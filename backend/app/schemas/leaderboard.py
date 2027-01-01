from datetime import datetime

from pydantic import BaseModel

from app.core.constants import Difficulty, Instrument


class RankingItem(BaseModel):
    rank: int
    nickname: str
    instrument: Instrument
    difficulty: Difficulty
    score: int
    accuracy: float
    max_combo: int
    played_at: datetime


class LeaderboardPage(BaseModel):
    items: list[RankingItem]
    page: int
    size: int
    total: int
