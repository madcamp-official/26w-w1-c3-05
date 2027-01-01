from typing import Annotated

from fastapi import Depends, Header
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.core.security import hash_guest_token
from app.db.database import get_db
from app.models import User


def get_current_user(
    authorization: Annotated[str | None, Header()] = None,
    db: Session = Depends(get_db),
) -> User:
    if not authorization:
        raise AppException(
            401, "TOKEN_REQUIRED", "게스트 인증 토큰이 필요합니다."
        )

    scheme, separator, token = authorization.partition(" ")
    if (
        not separator
        or scheme.lower() != "bearer"
        or not token.strip()
        or " " in token.strip()
    ):
        raise AppException(
            401, "INVALID_TOKEN", "유효하지 않은 게스트 토큰입니다."
        )

    token_hash = hash_guest_token(token.strip())
    user = db.scalar(select(User).where(User.token_hash == token_hash))
    if user is None:
        raise AppException(
            401, "INVALID_TOKEN", "유효하지 않거나 폐기된 게스트 토큰입니다."
        )
    return user
