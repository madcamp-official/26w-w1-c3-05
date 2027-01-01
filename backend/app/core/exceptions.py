from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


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
