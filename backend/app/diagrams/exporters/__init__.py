"""Diagram exporters package (HTML, SVG, Block Registry JSON, PDF, PNG)."""

from __future__ import annotations

import json
import re
from typing import Literal

from app.diagrams.exporters.pdf import build_vector_pdf_bytes
from app.diagrams.exporters.png import render_svg_to_png_bytes
from app.diagrams.renderer import render_diagram
from app.diagrams.tokens import DEFAULT_PROFILES
from app.diagrams.validator import sanitize_svg_safety
from app.models.diagram import BlockRegistry, CamelModel, DiagramDocument
from app.models.profile import DesignProfile

ExportFormat = Literal["html", "svg", "png", "pdf", "json"]


class ExportResult(CamelModel):
    format: ExportFormat
    filename: str
    mime_type: str
    content: str | bytes
    block_registry: BlockRegistry


def _normalize_json_numbers(obj: object) -> object:
    if isinstance(obj, float) and obj.is_integer():
        return int(obj)
    if isinstance(obj, dict):
        return {k: _normalize_json_numbers(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_normalize_json_numbers(v) for v in obj]
    return obj


def _slugify(title: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-") or "pylens-diagram"


def export_diagram(
    doc: DiagramDocument,
    profile: DesignProfile | None = None,
    format_name: ExportFormat = "html",
) -> ExportResult:
    prof = profile if profile is not None else DEFAULT_PROFILES[0]
    rendered = render_diagram(doc, prof)
    base_name = _slugify(doc.title)

    if format_name == "html":
        return ExportResult(
            format="html",
            filename=f"{base_name}.html",
            mime_type="text/html;charset=utf-8",
            content=rendered.html,
            block_registry=rendered.block_registry,
        )
    if format_name == "svg":
        clean_svg = sanitize_svg_safety(rendered.svg).sanitized
        return ExportResult(
            format="svg",
            filename=f"{base_name}.svg",
            mime_type="image/svg+xml;charset=utf-8",
            content=f'<?xml version="1.0" encoding="UTF-8"?>\n{clean_svg}',
            block_registry=rendered.block_registry,
        )
    if format_name == "json":
        registry_json = json.dumps(
            _normalize_json_numbers(
                rendered.block_registry.model_dump(by_alias=True, exclude_none=True)
            ),
            indent=2,
            ensure_ascii=False,
        )
        return ExportResult(
            format="json",
            filename=f"{base_name}.blocks.json",
            mime_type="application/json;charset=utf-8",
            content=registry_json,
            block_registry=rendered.block_registry,
        )
    if format_name == "pdf":
        return ExportResult(
            format="pdf",
            filename=f"{base_name}.pdf",
            mime_type="application/pdf",
            content=build_vector_pdf_bytes(doc, rendered.layout.width, rendered.layout.height),
            block_registry=rendered.block_registry,
        )
    if format_name == "png":
        return ExportResult(
            format="png",
            filename=f"{base_name}.png",
            mime_type="image/png",
            content=render_svg_to_png_bytes(rendered.svg),
            block_registry=rendered.block_registry,
        )
    raise ValueError(f"Unsupported export format: {format_name!r}")


__all__ = [
    "ExportFormat",
    "ExportResult",
    "build_vector_pdf_bytes",
    "export_diagram",
    "render_svg_to_png_bytes",
]
