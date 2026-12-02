"""Deterministic offline diagram generator ported from src/lib/diagram/ai.server.ts."""

from __future__ import annotations

import re

from app.ai.intent import detect_diagram_intent
from app.diagrams.layouts import build_sample_document
from app.diagrams.registry import get_diagram_type
from app.models.diagram import (
    DiagramDocument,
    DiagramEdge,
    DiagramNode,
    DiagramTypeId,
    NodeKind,
)

_PREFIX_RE = re.compile(r"^(make|create|draw|generate|show|give)\s+(me\s+)?(an?|the)?\s*", re.I)
_NOISE_RE = re.compile(r"\b(diagram|chart|graph|map|of|for|showing)\b", re.I)
_PART_SPLIT_RE = re.compile(r"\s*(?:,|->|-->|→|and|vs)\s*", re.I)
_TRAILING_PUNCT_RE = re.compile(r"[.!?]+$")


def infer_node_kind(label: str) -> NodeKind:
    lower = label.lower()
    if re.search(r"(postgres|mysql|sqlite|mongo|db|database|warehouse|store)", lower):
        return "database"
    if re.search(r"(redis|cache|memcached)", lower):
        return "cache"
    if re.search(r"(kafka|rabbit|sqs|queue|broker|bus)", lower):
        return "queue"
    if re.search(r"(user|client|browser|mobile|customer|frontend)", lower):
        return "user"
    if re.search(r"(api|gateway|router|proxy|graphql|rest)", lower):
        return "api"
    if re.search(r"(worker|server|backend|auth|engine|service)", lower):
        return "server"
    if re.search(r"(s3|blob|bucket|storage|lake)", lower):
        return "storage"
    if re.search(r"(stripe|github|external|third-party|webhook|cdn)", lower):
        return "external"
    return "service"


def generate_diagram_locally(
    prompt: str,
    preferred_type: DiagramTypeId | None = None,
) -> DiagramDocument:
    intent = detect_diagram_intent(prompt, preferred_type)
    diagram_type = intent.selected_type
    base = build_sample_document(diagram_type)

    cleaned = _NOISE_RE.sub(" ", _PREFIX_RE.sub("", prompt)).strip()
    raw_parts = [_TRAILING_PUNCT_RE.sub("", p.strip()) for p in _PART_SPLIT_RE.split(cleaned)]
    raw_parts = [p for p in raw_parts if 2 <= len(p) <= 42]

    if len(raw_parts) >= 2 and base.nodes and diagram_type != "packet-structure":
        unique = list(dict.fromkeys(raw_parts))[:9]
        mid_idx = len(unique) // 2
        nodes = [
            DiagramNode(
                id=f"n{idx + 1}",
                label=label[0].upper() + label[1:],
                kind=infer_node_kind(label),
                focal=(idx == mid_idx),
                step=idx + 1,
            )
            for idx, label in enumerate(unique)
        ]
        edges = [
            DiagramEdge(
                from_node=nodes[i].id,
                to=nodes[i + 1].id,
                role="link" if i == 0 else "default",
                style="solid",
                step=i + 1,
            )
            for i in range(len(nodes) - 1)
        ]

        title = f"{prompt[:53]}..." if len(prompt) > 56 else prompt
        split_note = (
            " Consider splitting into overview + detail." if intent.recommend_overview_split else ""
        )
        return base.model_copy(
            update={
                "type": diagram_type,
                "title": title,
                "subtitle": (
                    f"{get_diagram_type(diagram_type).name} · Deterministic semantic layout"
                ),
                "explanation": f"{intent.rationale}{split_note}",
                "nodes": nodes,
                "zones": [],
                "edges": edges,
            }
        )

    title = f"{prompt[:53]}..." if len(prompt) > 56 else (prompt or base.title)
    return base.model_copy(
        update={
            "title": title,
            "explanation": intent.rationale,
        }
    )
