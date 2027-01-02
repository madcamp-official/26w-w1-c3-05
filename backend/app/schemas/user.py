import re
import unicodedata
from datetime import datetime
from uuid import UUID
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


NICKNAME_PATTERN = re.compile(r"^[가-힣A-Za-z0-9_]{2,12}$")
NICKNAME_ERROR = (
    "invalid_nickname: 닉네임은 한글, 영문, 숫자, 밑줄로 2~12자까지 입력해 주세요."
)


class StrictSchema(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class NicknameBody(StrictSchema):
    nickname: str = Field(..., description="2~12자 닉네임")

    @field_validator("nickname")
    @classmethod
    def normalize_and_validate_nickname(cls, value: str) -> str:
        normalized = unicodedata.normalize("NFC", value.strip())
        if not NICKNAME_PATTERN.fullmatch(normalized):
            raise ValueError(NICKNAME_ERROR)
        return normalized


class UserResponseData(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    user_id: UUID = Field(validation_alias="id")
    nickname: str
    created_at: datetime
    account_type: Literal["GUEST", "MEMBER"]
    login_id: str | None


class UserResponse(BaseModel):
    user: UserResponseData


class GuestResponse(UserResponse):
    guest_token: str
    token_type: str = "Bearer"


class LoginBody(StrictSchema):
    login_id: str
    password: str

    @field_validator("login_id")
    @classmethod
    def validate_login_id(cls, value: str) -> str:
        if not re.fullmatch(r"[a-z0-9_]{4,20}", value):
            raise ValueError("invalid_login_id")
        return value

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        if not 8 <= len(value) <= 64:
            raise ValueError("invalid_password")
        return value


class SignupBody(LoginBody, NicknameBody):
    pass


class AccessResponse(UserResponse):
    access_token: str
    token_type: str = "Bearer"
