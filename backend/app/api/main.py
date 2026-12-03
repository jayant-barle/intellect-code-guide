"""FastAPI application factory for the PyLens Python Diagram Backend."""

from __future__ import annotations

import logging
import os

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import diagrams_router
from app.diagrams.registry import search_diagram_types

logger = logging.getLogger(__name__)

_DEFAULT_CORS_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173"
_DEFAULT_MAX_BODY_BYTES = 2 * 1024 * 1024  # 2 MiB


def _parse_cors_origins() -> list[str]:
    raw = os.environ.get("PYLENS_CORS_ORIGINS", _DEFAULT_CORS_ORIGINS)
    origins = [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]
    if not origins:
        raise ValueError("PYLENS_CORS_ORIGINS must contain at least one explicit origin.")
    for origin in origins:
        if origin == "*":
            raise ValueError(
                "Wildcard '*' in PYLENS_CORS_ORIGINS is disallowed; specify explicit origins."
            )
        if not (origin.startswith("http://") or origin.startswith("https://")):
            raise ValueError(
                f"Invalid CORS origin {origin!r}; expected an http:// or https:// URL."
            )
    return origins


def _parse_max_body_bytes() -> int:
    raw = os.environ.get("PYLENS_MAX_BODY_BYTES", str(_DEFAULT_MAX_BODY_BYTES)).strip()
    try:
        limit = int(raw)
    except ValueError as exc:
        raise ValueError(f"PYLENS_MAX_BODY_BYTES must be an integer, got {raw!r}.") from exc
    if limit < 1024:
        raise ValueError(f"PYLENS_MAX_BODY_BYTES must be >= 1024 bytes, got {limit}.")
    return limit


def create_app() -> FastAPI:
    origins = _parse_cors_origins()
    max_body_bytes = _parse_max_body_bytes()

    app = FastAPI(
        title="PyLens Diagram Design Engine API",
        version="1.5.0",
        debug=False,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization", "Accept"],
    )

    @app.middleware("http")
    async def enforce_request_size_limit(request: Request, call_next: object) -> object:
        content_length = request.headers.get("content-length")
        if content_length is not None:
            try:
                if int(content_length) > max_body_bytes:
                    return JSONResponse(
                        status_code=413,
                        content={"detail": "Request body exceeds maximum allowed size."},
                    )
            except ValueError:
                return JSONResponse(
                    status_code=400,
                    content={"detail": "Invalid Content-Length header."},
                )
        if request.method in {"POST", "PUT", "PATCH"}:
            body = await request.body()
            if len(body) > max_body_bytes:
                return JSONResponse(
                    status_code=413,
                    content={"detail": "Request body exceeds maximum allowed size."},
                )
        return await call_next(request)  # type: ignore[operator]

    @app.exception_handler(Exception)
    async def handle_unexpected_exception(request: Request, exc: Exception) -> JSONResponse:
        logger.error("Unhandled %s on %s %s", type(exc).__name__, request.method, request.url.path)
        return JSONResponse(
            status_code=500,
            content={"detail": "Internal server error."},
        )

    @app.get("/health")
    def health() -> JSONResponse:
        try:
            import resvg_py  # noqa: F401

            ready = len(search_diagram_types("")) == 54
        except Exception:  # noqa: BLE001
            ready = False
        if not ready:
            return JSONResponse(
                status_code=503,
                content={"ok": False, "version": "1.5.0"},
            )
        return JSONResponse(
            status_code=200,
            content={"ok": True, "version": "1.5.0"},
        )

    app.include_router(diagrams_router)
    return app


app = create_app()
