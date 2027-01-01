from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.core.exceptions import AppException
from app.core.security import create_guest_token, hash_guest_token
from app.db.database import get_db
from app.models import User
from app.schemas.user import GuestResponse, NicknameBody, UserResponse


router = APIRouter(prefix="/users", tags=["Users"])


@router.post(
    "",
    response_model=GuestResponse,
    status_code=status.HTTP_201_CREATED,
    summary="게스트 생성",
)
def create_guest(
    body: NicknameBody,
    response: Response,
    db: Session = Depends(get_db),
) -> GuestResponse:
    nickname = body.nickname
    raw_token = create_guest_token()
    user = User(nickname=nickname, token_hash=hash_guest_token(raw_token))
    db.add(user)
    try:
        db.commit()
        db.refresh(user)
    except IntegrityError:
        db.rollback()
        raise AppException(
            500, "INTERNAL_ERROR", "게스트 생성 중 오류가 발생했습니다."
        ) from None

    return GuestResponse(
        user=user,
        guest_token=raw_token,
        token_type="Bearer",
    )


@router.get(
    "/me",
    response_model=UserResponse,
    summary="현재 사용자 조회",
)
def read_current_user(
    current_user: User = Depends(get_current_user),
) -> UserResponse:
    return UserResponse(user=current_user)


@router.patch(
    "/me",
    response_model=UserResponse,
    summary="닉네임 변경",
)
def update_nickname(
    body: NicknameBody,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    current_user.nickname = body.nickname
    db.commit()
    db.refresh(current_user)
    return UserResponse(user=current_user)
