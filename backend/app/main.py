from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.auth import router as auth_router
from app.api.songs import router as songs_router
from app.api.health import router as health_router
from app.api.leaderboard import router as leaderboard_router
from app.api.records import router as records_router
from app.api.users import router as users_router
from app.core.config import Settings
from app.core.exceptions import register_exception_handlers


def create_app(settings: Settings | None = None) -> FastAPI:
    config = settings or Settings()
    api = FastAPI(
        title=config.app_name,
        version="2.0.0",
        docs_url="/api/docs",
        redoc_url="/api/redoc",
        openapi_url="/api/openapi.json",
        swagger_ui_oauth2_redirect_url="/api/docs/oauth2-redirect",
    )
    register_exception_handlers(api)
    api.add_middleware(
        CORSMiddleware,
        allow_origins=config.cors_origins,
        allow_methods=["GET", "POST", "PATCH"],
        allow_headers=["Authorization", "Content-Type"],
    )
    api.include_router(health_router, prefix="/api")
    api.include_router(users_router, prefix="/api")
    api.include_router(auth_router, prefix="/api")
    api.include_router(songs_router, prefix="/api")
    api.include_router(records_router, prefix="/api")
    api.include_router(leaderboard_router, prefix="/api")
    return api


app = create_app()
