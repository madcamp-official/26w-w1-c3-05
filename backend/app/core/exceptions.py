from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError, SQLAlchemyError


class AppException(Exception):
    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        field: str | None = None,
    ) -> None:
        self.status_code = status_code
        self.code = code
        self.message = message
        self.field = field


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(SQLAlchemyError)
    async def database_failure(request: Request, exc: SQLAlchemyError):
        return JSONResponse(status_code=500, content=internal_error_response())

    @app.exception_handler(OperationalError)
    async def database_error(request: Request, exc: OperationalError):
        return await app_exception_handler(
            request, AppException(503, "SERVICE_UNAVAILABLE", "잠시 후 다시 시도해 주세요.")
        )

    @app.exception_handler(AppException)
    async def app_exception_handler(
        request: Request, exc: AppException
    ) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "code": exc.code,
                    "message": exc.message,
                    "field": exc.field,
                }
            },
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        errors = exc.errors()
        invalid_nickname = any(
            error.get("loc", ())[-1:] == ("nickname",)
            and "invalid_nickname" in str(error.get("ctx", {}).get("error", ""))
            for error in errors
        )
        if invalid_nickname:
            status_code = 422
            code = "INVALID_NICKNAME"
            message = (
                "닉네임은 한글, 영문, 숫자, 밑줄로 2~12자까지 입력해 주세요."
            )
            field = "nickname"
        elif any("invalid_login_id" in str(e.get("ctx", {}).get("error", "")) for e in errors):
            status_code, code, message, field = 422, "INVALID_LOGIN_ID", "로그인 ID 형식을 확인해 주세요.", "login_id"
        elif any("invalid_password" in str(e.get("ctx", {}).get("error", "")) for e in errors):
            status_code, code, message, field = 422, "INVALID_PASSWORD", "비밀번호는 8~64자입니다.", "password"
        elif any(error.get("type") == "json_invalid" for error in errors):
            status_code = 400
            code = "INVALID_JSON"
            message = "요청 본문이 올바른 JSON 형식이 아닙니다."
            field = None
        else:
            status_code = 422
            code = "VALIDATION_ERROR"
            message = "요청 필수값 또는 데이터 형식을 확인해 주세요."
            location = errors[0].get("loc", ()) if errors else ()
            field = str(location[-1]) if len(location) > 1 else None
            if errors and request.url.path.startswith(("/api/records", "/api/leaderboard")) and (
                location[0:1] == ("query",) or errors[0]["type"] not in ("missing", "extra_forbidden")
            ):
                field = str(location[1]) if len(location) > 1 else None
                code = {
                    "mode": "INVALID_MODE", "instrument": "INVALID_INSTRUMENT",
                    "difficulty": "INVALID_DIFFICULTY", "chart_id": "INVALID_CHART",
                    "judgments": "INVALID_JUDGMENTS", "page": "INVALID_PAGINATION",
                    "size": "INVALID_PAGINATION",
                }.get(field, code)

        return JSONResponse(
            status_code=status_code,
            content={
                "error": {
                    "code": code,
                    "message": message,
                    "field": field,
                }
            },
        )


def internal_error_response() -> dict:
    return {
        "error": {
            "code": "INTERNAL_ERROR",
            "message": "서버 내부 오류가 발생했습니다.",
            "field": None,
        }
    }
