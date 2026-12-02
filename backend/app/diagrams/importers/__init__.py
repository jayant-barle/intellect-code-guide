"""Diagram importers package (Mermaid, Draw.io XML, Excalidraw JSON, PlantUML)."""

from __future__ import annotations

from app.diagrams.importers.common import ImportFormat, ImportResult
from app.diagrams.importers.drawio import import_drawio, sanitize_drawio_label
from app.diagrams.importers.excalidraw import import_excalidraw
from app.diagrams.importers.mermaid import import_mermaid
from app.diagrams.importers.plantuml import import_plantuml


def import_diagram(
    format_name: ImportFormat,
    source: str,
    title: str | None = None,
) -> ImportResult:
    if format_name == "mermaid":
        return import_mermaid(source, title)
    if format_name == "drawio":
        return import_drawio(source, title)
    if format_name == "excalidraw":
        return import_excalidraw(source, title)
    if format_name == "plantuml":
        return import_plantuml(source, title)
    raise ValueError(f"Unsupported import format: {format_name!r}")


__all__ = [
    "ImportFormat",
    "ImportResult",
    "import_diagram",
    "import_drawio",
    "import_excalidraw",
    "import_mermaid",
    "import_plantuml",
    "sanitize_drawio_label",
]
