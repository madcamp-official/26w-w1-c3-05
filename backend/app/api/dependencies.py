from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.core.security import hash_guest_token
from app.db.base import utc_now
from app.db.database import get_db
from app.models import LoginSession, User


bearer_scheme = HTTPBearer(
    auto_error=False,
    description="게스트 생성 시 받은 guest_token 또는 회원 가입/로그인 시 받은 access_token을 입력하세요.",
)


def get_authorization_header(
    request: Request,
    _credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> str | None:
    # Advertise the Bearer scheme in Swagger, but preserve the raw header so
    # session validation can distinguish missing and malformed credentials.
    return request.headers.get("authorization")


AuthorizationHeader = Annotated[str | None, Depends(get_authorization_header)]


def resolve_session(db: Session, authorization: str | None) -> LoginSession:
    if authorization is None:
        raise AppException(401, "TOKEN_REQUIRED", "인증 토큰이 필요합니다.")
    scheme, separator, token = authorization.partition(" ")
    if not separator or scheme.lower() != "bearer" or not token.strip() or any(c.isspace() for c in token.strip()):
        raise AppException(401, "INVALID_TOKEN", "유효하지 않은 인증 토큰입니다.")
    session = db.scalar(select(LoginSession).where(LoginSession.token_hash == hash_guest_token(token.strip())))
    if session is None or (session.expires_at is not None and session.expires_at <= utc_now()):
        raise AppException(401, "INVALID_TOKEN", "유효하지 않거나 만료된 인증 토큰입니다.")
    return session


def get_current_session(
    authorization: AuthorizationHeader,
    db: Session = Depends(get_db),
) -> LoginSession:
    return resolve_session(db, authorization)


def get_current_user(session: LoginSession = Depends(get_current_session)) -> User:
    return session.user
