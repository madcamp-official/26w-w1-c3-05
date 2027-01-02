from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.constants import Difficulty, Instrument
from app.db.database import get_db
from app.schemas.leaderboard import LeaderboardPage
from app.services.leaderboard_service import get_leaderboard

router = APIRouter(prefix="/leaderboard", tags=["Leaderboard"])


@router.get("", summary="난이도별 전체 및 악기별 공개 랭킹")
def leaderboard(
    db: Annotated[Session, Depends(get_db)],
    difficulty: Difficulty,
    instrument: Instrument | None = None,
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    song_id: str | None = None,
) -> LeaderboardPage:
    """클리어한 회원마다 한 건씩 (비회원도 조회 가능), 점수, 최대 콤보, 달성 시각, 기록 ID 순으로 정렬한다."""
    return get_leaderboard(db, difficulty, instrument, page, size, song_id)
