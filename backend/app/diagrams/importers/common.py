"""Shared types and label helpers for diagram importers."""

from __future__ import annotations

import re
from typing import Literal

from pydantic import Field

from app.models.diagram import CamelModel, DiagramDocument, NodeKind

ImportFormat = Literal["mermaid", "drawio", "excalidraw", "plantuml"]


class ImportResult(CamelModel):
    ok: bool
    source_format: ImportFormat
    preserved_source: str
    document: DiagramDocument | None = None
    warnings: list[str] = Field(default_factory=list)
    errors: list[str] = Field(default_factory=list)


_BRACKET_RE = re.compile(r"^([A-Za-z0-9_-]+)\s*[\[\(\{<]+([^\]\)\}>]+)[\]\)\}>]+$")


def infer_kind_from_label(label: str) -> NodeKind:
    lower = label.lower()
    if any(tok in lower for tok in ("db", "postgres", "sql", "mongo")):
        return "database"
    if "redis" in lower or "cache" in lower:
        return "cache"
    if "queue" in lower or "kafka" in lower or "sqs" in lower:
        return "queue"
    if "user" in lower or "client" in lower or "browser" in lower:
        return "user"
    if "api" in lower or "gateway" in lower:
        return "api"
    if "server" in lower or "worker" in lower:
        return "server"
    return "service"


def clean_node_label(raw: str) -> tuple[str, NodeKind | None]:
    trimmed = re.sub(r'^["\'`]|["\'`]$', "", raw.strip())
    match = _BRACKET_RE.match(trimmed)
    if match:
        is_decision = "{" in trimmed and "}" in trimmed
        return match.group(2).strip(), ("decision" if is_decision else None)
    return trimmed, None
