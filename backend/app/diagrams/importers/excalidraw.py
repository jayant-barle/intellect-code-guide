"""Excalidraw JSON importer ported from src/lib/diagram/importers.ts."""

from __future__ import annotations

import json

from app.diagrams.importers.common import ImportResult, infer_kind_from_label
from app.models.diagram import DiagramDocument, DiagramEdge, DiagramNode


def import_excalidraw(source: str, title: str | None = None) -> ImportResult:
    warnings: list[str] = []
    errors: list[str] = []

    try:
        parsed = json.loads(source)
    except json.JSONDecodeError:
        return ImportResult(
            ok=False,
            source_format="excalidraw",
            preserved_source=source,
            warnings=warnings,
            errors=["Invalid Excalidraw JSON."],
        )

    elements = parsed.get("elements") if isinstance(parsed, dict) else None
    if not isinstance(elements, list):
        return ImportResult(
            ok=False,
            source_format="excalidraw",
            preserved_source=source,
            warnings=warnings,
            errors=["Excalidraw JSON missing 'elements' array."],
        )

    text_by_container: dict[str, str] = {}
    for el in elements:
        if not isinstance(el, dict):
            continue
        if (
            el.get("type") == "text"
            and isinstance(el.get("containerId"), str)
            and isinstance(el.get("text"), str)
        ):
            text_by_container[el["containerId"]] = el["text"].strip()

    nodes: list[DiagramNode] = []
    edges: list[DiagramEdge] = []

    for el in elements:
        if not isinstance(el, dict) or el.get("isDeleted"):
            continue
        el_id = str(el.get("id") or "")
        if not el_id:
            continue

        el_type = el.get("type")
        if el_type in ("rectangle", "diamond", "ellipse"):
            label = text_by_container.get(el_id) or el_id
            nodes.append(
                DiagramNode(
                    id=el_id,
                    label=label,
                    kind="decision" if el_type == "diamond" else infer_kind_from_label(label),
                )
            )
        elif el_type in ("arrow", "line"):
            start_b = el.get("startBinding")
            end_b = el.get("endBinding")
            start_id = start_b.get("elementId") if isinstance(start_b, dict) else None
            end_id = end_b.get("elementId") if isinstance(end_b, dict) else None
            if start_id and end_id:
                edges.append(
                    DiagramEdge(
                        id=el_id,
                        from_node=str(start_id),
                        to=str(end_id),
                        label=text_by_container.get(el_id),
                        role="default",
                        style="dashed" if el.get("strokeStyle") == "dashed" else "solid",
                    )
                )

    if not nodes:
        return ImportResult(
            ok=False,
            source_format="excalidraw",
            preserved_source=source,
            warnings=warnings,
            errors=["No shapes found in Excalidraw scene."],
        )

    doc = DiagramDocument(
        type="architecture",
        title=title or "Imported Excalidraw Diagram",
        nodes=nodes,
        edges=edges,
    )
    return ImportResult(
        ok=True,
        source_format="excalidraw",
        preserved_source=source,
        document=doc,
        warnings=warnings,
        errors=errors,
    )
