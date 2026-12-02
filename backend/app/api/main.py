"""FastAPI application factory for the PyLens Python Diagram Backend."""

from __future__ import annotations

import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import diagrams_router


def create_app() -> FastAPI:
    app = FastAPI(
        title="PyLens Diagram Design Engine API",
        version="1.5.0",
    )
    origins = [
        o.strip()
        for o in os.environ.get(
            "PYLENS_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
        ).split(",")
        if o.strip()
    ]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/health")
    def health() -> dict[str, str | bool]:
        return {"ok": True, "version": "1.5.0"}

    app.include_router(diagrams_router)
    return app


app = create_app()
