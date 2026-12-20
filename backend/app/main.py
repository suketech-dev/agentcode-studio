import logging
import os
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app import config
from app.api.chat import router as chat_router
from app.api.commands import router as commands_router
from app.api.projects import router as projects_router
from app.api.proposals import router as proposals_router
from app.config import ALLOWED_ORIGINS, DEFAULT_MODEL, FRONTEND_DIST_DIR
from app.db.database import get_db, init_db
from app.security.auth_guard import PUBLIC_PATHS, is_request_authorized

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("gemini_workspace")

MUTATING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def _apply_security_headers(response):
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "same-origin")
    return response


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    auth_mode = "enabled" if config.APP_ACCESS_TOKEN else "disabled"
    logger.info(
        "Agentcode Studio API started (default_model=%s, auth=%s)",
        DEFAULT_MODEL,
        auth_mode,
    )
    yield


app = FastAPI(title="Agentcode Studio API", version="2.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Requested-With"],
)


@app.middleware("http")
async def security_headers_and_origin_guard(request: Request, call_next):
    if request.method != "OPTIONS" and request.url.path not in PUBLIC_PATHS:
        expected_token = config.APP_ACCESS_TOKEN
        if expected_token and not is_request_authorized(
            request.headers.get("authorization"),
            expected_token,
            config.APP_AUTH_USERNAME,
        ):
            unauthorized = JSONResponse(
                status_code=401,
                content={"detail": "Authentication required."},
                headers={"WWW-Authenticate": 'Basic realm="Agentcode Studio", charset="UTF-8"'},
            )
            return _apply_security_headers(unauthorized)

    if request.method in MUTATING_METHODS and request.url.path.startswith("/api/"):
        origin = request.headers.get("origin")
        if origin and origin not in config.ALLOWED_ORIGINS:
            forbidden = JSONResponse(
                status_code=403,
                content={"detail": f"Origin '{origin}' is not allowed."},
            )
            return _apply_security_headers(forbidden)

    response = await call_next(request)
    return _apply_security_headers(response)


app.include_router(projects_router)
app.include_router(chat_router)
app.include_router(proposals_router)
app.include_router(commands_router)


@app.get("/health")
def health_check() -> dict[str, Any]:
    db_ok = True
    try:
        with get_db() as conn:
            conn.execute("SELECT 1").fetchone()
    except Exception:
        db_ok = False
    return {
        "status": "ok" if db_ok else "degraded",
        "db": "ok" if db_ok else "error",
        "api_key_configured": bool(os.getenv("GEMINI_API_KEY")),
        "default_model": DEFAULT_MODEL,
        "auth_enabled": bool(config.APP_ACCESS_TOKEN),
        "version": app.version,
    }


def _mount_frontend_if_built() -> None:
    index_file = FRONTEND_DIST_DIR / "index.html"
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if not index_file.is_file():
        return
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path in ("api", "docs", "openapi.json", "redoc"):
            return JSONResponse(status_code=404, content={"detail": "Not found."})
        candidate = (FRONTEND_DIST_DIR / full_path).resolve(strict=False)
        dist_root = FRONTEND_DIST_DIR.resolve(strict=False)
        if full_path and candidate.is_relative_to(dist_root) and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(index_file))


_mount_frontend_if_built()
