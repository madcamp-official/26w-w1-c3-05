from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.db.database import get_db
from app.models import User
from app.schemas.user import GuestResponse, NicknameBody, UserResponse
from app.services.auth_service import commit_account, issue_session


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
    user = User(nickname=body.nickname)
    db.add(user)
    raw_token = issue_session(db, user, member=False)
    commit_account(db)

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
    commit_account(db)
    db.refresh(current_user)
    return UserResponse(user=current_user)
