from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.services.catalog import songs_with_charts
from app.schemas.catalog import SongsResponse

router = APIRouter(prefix="/songs", tags=["Songs"])


@router.get("")
def list_songs(db: Annotated[Session, Depends(get_db)]) -> SongsResponse:
    return SongsResponse.model_validate({"items": songs_with_charts(db)})
