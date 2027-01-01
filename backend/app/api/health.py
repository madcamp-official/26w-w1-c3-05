from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(tags=["Health"])


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"


@router.get("/health", summary="서버 실행 상태 확인")
def health() -> HealthResponse:
    """FastAPI 프로세스가 요청에 응답하는지 확인한다."""
    return HealthResponse()
