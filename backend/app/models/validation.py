"""Pydantic v2 validation models ported from src/lib/diagram/types.ts."""

from __future__ import annotations

from typing import Literal

from app.models.diagram import CamelModel

ValidationSeverity = Literal["error", "warning", "info"]

ValidationCategory = Literal[
    "overlap",
    "text-overflow",
    "out-of-bounds",
    "connector-attachment",
    "arrow-intersection",
    "clipped-label",
    "crowded-connection",
    "accessibility",
    "svg-safety",
]


class ValidationFinding(CamelModel):
    id: str
    category: ValidationCategory
    severity: ValidationSeverity
    message: str
    suggestion: str
    element_ids: list[str] | None = None
    auto_fixable: bool


class ValidationReport(CamelModel):
    valid: bool
    score: float
    error_count: int
    warning_count: int
    findings: list[ValidationFinding]
