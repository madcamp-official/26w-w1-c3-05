from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.core.constants import Difficulty, Instrument
from app.core.exceptions import AppException
from app.db.database import get_db
from app.models import User
from app.schemas.live_play import LivePlay
from app.schemas.record import BestResponse, RecordsPage, SaveRecordResponse, BestRecordsResponse
from app.services.catalog import DatabaseCatalog
from app.services.best_record_service import list_bests
from app.services.record_service import best_record, history, public_record, save_record

router = APIRouter(prefix="/records", tags=["Records"])
Guest = Annotated[User, Depends(get_current_user)]
Database = Annotated[Session, Depends(get_db)]


def get_catalog(db: Database) -> DatabaseCatalog:
    return DatabaseCatalog(db)


def require_json(request: Request) -> None:
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
        raise AppException(415, "UNSUPPORTED_MEDIA_TYPE", "JSON으로 전송해 주세요.")


@router.post("", status_code=201, summary="실전 공연 결과 저장",
             responses={200: {"model": SaveRecordResponse, "description": "동일 요청 재시도"}},
             dependencies=[Depends(require_json)])
def save(body: LivePlay, user: Guest, db: Database, response: Response,
         catalog: Annotated[DatabaseCatalog, Depends(get_catalog)]) -> SaveRecordResponse:
    result, created = save_record(db, user.id, body, catalog)
    if not created:
        response.status_code = 200
    return result


@router.get("/me", summary="개인 공연 기록")
def records(user: Guest, db: Database, difficulty: Difficulty | None = None,
            instrument: Instrument | None = None, page: int = Query(1, ge=1),
            size: int = Query(20, ge=1, le=100), song_id: str | None = None) -> RecordsPage:
    return history(db, user.id, difficulty, instrument, page, size, song_id)


@router.get("/me/best", summary="개인 최고 기록")
def best(user: Guest, db: Database, difficulty: Difficulty,
         instrument: Instrument | None = None, song_id: str | None = None) -> BestResponse:
    row = best_record(db, user.id, difficulty, instrument, song_id)
    return BestResponse(best=public_record(row) if row else None)


@router.get("/me/bests", summary="곡·악기·난이도별 최고 기록")
def bests(user: Guest, db: Database, song_id: str | None = None) -> BestRecordsResponse:
    return list_bests(db, user.id, song_id)
