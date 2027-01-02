from typing import Annotated

from fastapi import APIRouter, Depends, Response
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.api.dependencies import AuthorizationHeader, get_current_session, resolve_session
from app.core.exceptions import AppException
from app.db.database import get_db
from app.models import LoginSession, User
from app.schemas.user import AccessResponse, LoginBody, SignupBody
from app.services.auth_service import PASSWORDS, commit_account, issue_session, verify_password

router = APIRouter(prefix="/auth", tags=["Auth"])
Database = Annotated[Session, Depends(get_db)]


@router.post("/signup", status_code=201, openapi_extra={"security": [{}]})
def signup(body: SignupBody, db: Database,
           authorization: AuthorizationHeader) -> AccessResponse:
    # Serialize guest conversion so two requests cannot claim the same old token.
    password_hash = PASSWORDS.hash(body.password)
    db.connection().exec_driver_sql("BEGIN IMMEDIATE")
    if authorization is None:
        user = User(nickname=body.nickname)
        db.add(user)
    else:
        session = resolve_session(db, authorization)
        user = session.user
        if user.account_type == "MEMBER":
            raise AppException(409, "ALREADY_MEMBER", "이미 회원인 계정입니다.")
        # Revoke every guest session on conversion. User ID and records remain intact.
        db.execute(delete(LoginSession).where(LoginSession.user_id == user.id))
    user.nickname = body.nickname
    user.account_type = "MEMBER"
    user.login_id = body.login_id
    user.password_hash = password_hash
    raw = issue_session(db, user, member=True)
    commit_account(db)
    return AccessResponse(user=user, access_token=raw)


@router.post("/login")
def login(body: LoginBody, db: Database) -> AccessResponse:
    user = db.scalar(select(User).where(User.login_id == body.login_id, User.account_type == "MEMBER"))
    if not verify_password(user, body.password):
        raise AppException(401, "INVALID_CREDENTIALS", "아이디 또는 비밀번호를 확인해 주세요.")
    raw = issue_session(db, user, member=True)
    commit_account(db)
    return AccessResponse(user=user, access_token=raw)


@router.post("/logout", status_code=204)
def logout(db: Database, session: LoginSession = Depends(get_current_session)) -> Response:
    db.delete(session)
    db.commit()
    return Response(status_code=204)
