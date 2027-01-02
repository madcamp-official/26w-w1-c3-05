from datetime import timedelta

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.core.security import create_guest_token, hash_guest_token
from app.db.base import utc_now
from app.models import LoginSession, User


PASSWORDS = PasswordHasher()
# A missing login ID still incurs the same password verification work.
DUMMY_HASH = PASSWORDS.hash("unused-random-" + create_guest_token())


def issue_session(db: Session, user: User, *, member: bool) -> str:
    raw = create_guest_token()
    now = utc_now()
    db.add(LoginSession(user=user, token_hash=hash_guest_token(raw), created_at=now,
                        expires_at=now + timedelta(days=30) if member else None))
    return raw


def commit_account(db: Session):
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        reason = str(exc.orig)
        if "users.nickname" in reason:
            raise AppException(409, "NICKNAME_TAKEN", "이미 사용 중인 닉네임입니다.", "nickname") from None
        if "users.login_id" in reason:
            raise AppException(409, "LOGIN_ID_TAKEN", "이미 사용 중인 로그인 ID입니다.", "login_id") from None
        raise


def verify_password(user: User | None, password: str) -> bool:
    try:
        valid = PASSWORDS.verify(user.password_hash if user and user.password_hash else DUMMY_HASH, password)
    except (InvalidHashError, VerificationError):
        return False
    return bool(user and user.account_type == "MEMBER" and valid)
