"""Mermaid diagram importer ported from src/lib/diagram/importers.ts."""

from __future__ import annotations

import re

from app.diagrams.importers.common import (
    ImportResult,
    clean_node_label,
    infer_kind_from_label,
)
from app.models.diagram import (
    DiagramDocument,
    DiagramEdge,
    DiagramNode,
    DiagramTypeId,
    DiagramZone,
)

_FENCE_RE = re.compile(r"```(?:mermaid)?", re.IGNORECASE)
_ID_RE = re.compile(r"^([A-Za-z0-9_-]+)")
_SUBGRAPH_RE = re.compile(r"^subgraph\s+", re.IGNORECASE)
_PARTICIPANT_RE = re.compile(r"^(?:participant|actor)\s+", re.IGNORECASE)
_AS_SPLIT_RE = re.compile(r"\s+as\s+", re.IGNORECASE)
_SEQ_ARROW_RE = re.compile(r"^([A-Za-z0-9_-]+)\s*(-->>|->>|-->|->)\s*([A-Za-z0-9_-]+)\s*:\s*(.+)$")
_FLOW_LABELED_RE = re.compile(r"^(.+?)\s*(-->|-.->|==>|---)\s*\|([^|]+)\|\s*(.+)$")
_FLOW_SIMPLE_RE = re.compile(r"^(.+?)\s*(-->|-.->|==>|---)\s*(.+)$")
_STANDALONE_NODE_RE = re.compile(r"^[A-Za-z0-9_-]+\s*[\[\(\{]")


def import_mermaid(source: str, title: str | None = None) -> ImportResult:
    warnings: list[str] = []
    errors: list[str] = []
    trimmed = _FENCE_RE.sub("", source).strip()
    if not trimmed:
        return ImportResult(
            ok=False,
            source_format="mermaid",
            preserved_source=source,
            warnings=warnings,
            errors=["Mermaid input is empty."],
        )

    lines = [
        line.strip()
        for line in trimmed.splitlines()
        if line.strip() and not line.strip().startswith("%%")
    ]
    header = lines[0].lower() if lines else ""
    diagram_type: DiagramTypeId = "flowchart"
    if header.startswith("sequencediagram"):
        diagram_type = "sequence"
    elif header.startswith("statediagram"):
        diagram_type = "state"
    elif header.startswith("erdiagram"):
        diagram_type = "er"
    elif header.startswith("classdiagram"):
        diagram_type = "uml-class"
    elif header.startswith("gitgraph"):
        diagram_type = "git-graph"
    elif header.startswith("gantt"):
        diagram_type = "gantt"
    elif not header.startswith("flowchart") and not header.startswith("graph"):
        warnings.append(f'Unrecognized Mermaid header "{lines[0]}"; defaulting to flowchart.')

    node_map: dict[str, DiagramNode] = {}
    edges: list[DiagramEdge] = []
    zones: list[DiagramZone] = []
    current_zone: str | None = None

    def ensure_node(raw_token: str) -> str:
        stripped = raw_token.strip()
        id_match = _ID_RE.match(stripped)
        node_id = id_match.group(1) if id_match else stripped
        cleaned_label, cleaned_kind = clean_node_label(raw_token)
        if node_id not in node_map:
            label = cleaned_label or node_id
            node_map[node_id] = DiagramNode(
                id=node_id,
                label=label,
                kind=cleaned_kind or infer_kind_from_label(label),
                zone_id=current_zone,
            )
        elif cleaned_label and cleaned_label != node_id:
            existing = node_map[node_id]
            existing.label = cleaned_label
            if cleaned_kind is not None:
                existing.kind = cleaned_kind
        return node_id

    for line in lines[1:]:
        if _SUBGRAPH_RE.match(line):
            z_label = _SUBGRAPH_RE.sub("", line).strip()
            z_id = f"zone-{len(zones) + 1}"
            zones.append(DiagramZone(id=z_id, label=z_label, eyebrow=z_label))
            current_zone = z_id
            continue
        if line == "end":
            current_zone = None
            continue
        if _PARTICIPANT_RE.match(line):
            name = _AS_SPLIT_RE.split(_PARTICIPANT_RE.sub("", line))[0].strip()
            ensure_node(name)
            continue

        seq_match = _SEQ_ARROW_RE.match(line)
        if seq_match:
            from_id = ensure_node(seq_match.group(1))
            to_id = ensure_node(seq_match.group(3))
            arrow = seq_match.group(2)
            edges.append(
                DiagramEdge(
                    from_node=from_id,
                    to=to_id,
                    label=seq_match.group(4).strip(),
                    role="link" if ">>" in arrow else "default",
                    style="dashed" if arrow.startswith("--") else "solid",
                )
            )
            continue

        flow_labeled = _FLOW_LABELED_RE.match(line)
        if flow_labeled:
            from_id = ensure_node(flow_labeled.group(1))
            to_id = ensure_node(flow_labeled.group(4))
            op = flow_labeled.group(2)
            edges.append(
                DiagramEdge(
                    from_node=from_id,
                    to=to_id,
                    label=flow_labeled.group(3).strip(),
                    role="accent" if op == "==>" else "default",
                    style="dashed" if op == "-.->" else "solid",
                )
            )
            continue

        flow_simple = _FLOW_SIMPLE_RE.match(line)
        if flow_simple:
            from_id = ensure_node(flow_simple.group(1))
            to_id = ensure_node(flow_simple.group(3))
            op = flow_simple.group(2)
            edges.append(
                DiagramEdge(
                    from_node=from_id,
                    to=to_id,
                    role="accent" if op == "==>" else "default",
                    style="dashed" if op == "-.->" else "solid",
                )
            )
            continue

        if _STANDALONE_NODE_RE.match(line):
            ensure_node(line)

    nodes = list(node_map.values())
    if not nodes:
        return ImportResult(
            ok=False,
            source_format="mermaid",
            preserved_source=source,
            warnings=warnings,
            errors=["No nodes or connections could be extracted from Mermaid source."],
        )

    doc = DiagramDocument(
        type=diagram_type,
        title=title or "Imported Mermaid Diagram",
        nodes=nodes,
        zones=zones,
        edges=edges,
    )
    return ImportResult(
        ok=True,
        source_format="mermaid",
        preserved_source=source,
        document=doc,
        warnings=warnings,
        errors=errors,
    )
