"""PlantUML diagram importer ported from src/lib/diagram/importers.ts."""

from __future__ import annotations

import re

from app.diagrams.importers.common import ImportResult, infer_kind_from_label
from app.models.diagram import DiagramDocument, DiagramEdge, DiagramNode, NodeKind

_DECL_RE = re.compile(
    r'^(actor|database|participant|component|queue|cloud|node)\s+"?([^"]+)"?'
    r"(?:\s+as\s+([A-Za-z0-9_-]+))?",
    re.IGNORECASE,
)
_REL_RE = re.compile(
    r"^(\[?[^\].<>-]+\]?)\s*(-->|->|\.\.>|\.\.->|<--)\s*(\[?[^\].<>:-]+\]?)(?:\s*:\s*(.+))?$"
)


def import_plantuml(source: str, title: str | None = None) -> ImportResult:
    warnings: list[str] = []
    errors: list[str] = []
    if not source.strip():
        return ImportResult(
            ok=False,
            source_format="plantuml",
            preserved_source=source,
            warnings=warnings,
            errors=["PlantUML input is empty."],
        )

    lines = [
        line.strip()
        for line in source.splitlines()
        if line.strip()
        and not line.strip().startswith("'")
        and not line.strip().startswith("@start")
        and not line.strip().startswith("@end")
    ]

    node_map: dict[str, DiagramNode] = {}
    edges: list[DiagramEdge] = []
    is_sequence = False

    def ensure_node(raw: str, explicit_kind: NodeKind | None = None) -> str:
        label = re.sub(r'[\[\]"]', "", raw).strip()
        node_id = re.sub(r"\s+", "_", label)
        if node_id not in node_map:
            node_map[node_id] = DiagramNode(
                id=node_id,
                label=label,
                kind=explicit_kind or infer_kind_from_label(label),
            )
        return node_id

    for line in lines:
        decl = _DECL_RE.match(line)
        if decl:
            raw_kind = decl.group(1).lower()
            if raw_kind in ("participant", "actor"):
                is_sequence = True
            if raw_kind == "database":
                kind: NodeKind = "database"
            elif raw_kind == "actor":
                kind = "user"
            elif raw_kind == "queue":
                kind = "queue"
            elif raw_kind == "cloud":
                kind = "external"
            else:
                kind = "service"
            node_id = decl.group(3) or re.sub(r"\s+", "_", decl.group(2))
            node_map[node_id] = DiagramNode(id=node_id, label=decl.group(2).strip(), kind=kind)
            continue

        rel = _REL_RE.match(line)
        if rel:
            from_id = ensure_node(rel.group(1))
            to_id = ensure_node(rel.group(3))
            if rel.group(2) == "->":
                is_sequence = True
            edges.append(
                DiagramEdge(
                    from_node=from_id,
                    to=to_id,
                    label=rel.group(4).strip() if rel.group(4) else None,
                    role="default",
                    style="dashed" if ".." in rel.group(2) else "solid",
                )
            )

    nodes = list(node_map.values())
    if not nodes:
        return ImportResult(
            ok=False,
            source_format="plantuml",
            preserved_source=source,
            warnings=warnings,
            errors=["No nodes or relationships could be parsed from PlantUML source."],
        )

    doc = DiagramDocument(
        type="sequence" if is_sequence else "architecture",
        title=title or "Imported PlantUML Diagram",
        nodes=nodes,
        edges=edges,
    )
    return ImportResult(
        ok=True,
        source_format="plantuml",
        preserved_source=source,
        document=doc,
        warnings=warnings,
        errors=errors,
    )
