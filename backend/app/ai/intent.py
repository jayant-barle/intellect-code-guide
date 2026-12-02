"""AI diagram intent detection ported from src/lib/diagram/ai.server.ts."""

from __future__ import annotations

import re

from app.diagrams.registry import ALL_DIAGRAM_TYPES, get_diagram_type
from app.models.diagram import CamelModel, DiagramTypeId


class IntentResult(CamelModel):
    selected_type: DiagramTypeId
    confidence: float
    rationale: str
    recommend_overview_split: bool


_SEQ_RE = re.compile(r"\b(token|401|handshake|request|response|webhook|oauth)\b", re.IGNORECASE)
_QUAD_RE = re.compile(r"\b(impact|effort|2x2|quadrant|prioritiz)\b", re.IGNORECASE)
_DELTA_RE = re.compile(r"\b(before|after|migration|delta)\b", re.IGNORECASE)
_MEDALLION_RE = re.compile(r"\b(bronze|silver|gold|medallion|lakehouse)\b", re.IGNORECASE)
_PACKET_RE = re.compile(r"\b(bit|header|packet|offset|32-bit|tcp|udp)\b", re.IGNORECASE)
_DB_RE = re.compile(r"\b(table|foreign key|sql|schema|columns)\b", re.IGNORECASE)
_SPLIT_RE = re.compile(r"[,;\n]+")


def detect_diagram_intent(
    prompt: str,
    preferred_type: DiagramTypeId | None = None,
) -> IntentResult:
    if preferred_type is not None:
        meta = get_diagram_type(preferred_type)
        return IntentResult(
            selected_type=preferred_type,
            confidence=1.0,
            rationale=f'Using explicitly selected type "{meta.name}" ({meta.description}).',
            recommend_overview_split=False,
        )

    lower = prompt.lower()
    best_type: DiagramTypeId = "architecture"
    best_score = 0

    for meta in ALL_DIAGRAM_TYPES:
        score = 0
        if meta.id.replace("-", " ") in lower or meta.name.lower() in lower:
            score += 8
        for kw in meta.keywords:
            if kw in lower:
                score += 2
        if score > best_score:
            best_score = score
            best_type = meta.id

    if _SEQ_RE.search(prompt):
        best_type = "sequence"
        best_score = max(best_score, 7)
    elif _QUAD_RE.search(prompt):
        best_type = "quadrant"
        best_score = max(best_score, 7)
    elif _DELTA_RE.search(prompt):
        best_type = "architecture-delta"
        best_score = max(best_score, 7)
    elif _MEDALLION_RE.search(prompt):
        best_type = "medallion"
        best_score = max(best_score, 7)
    elif _PACKET_RE.search(prompt):
        best_type = "packet-structure"
        best_score = max(best_score, 7)
    elif _DB_RE.search(prompt) and best_score < 8:
        best_type = "db-schema"
        best_score = max(best_score, 7)

    token_count = len([s for s in _SPLIT_RE.split(prompt) if len(s.strip()) > 2])
    meta = get_diagram_type(best_type)

    return IntentResult(
        selected_type=best_type,
        confidence=min(0.98, 0.5 + best_score * 0.06),
        rationale=(
            f'Selected "{meta.name}" because the prompt aligns with {meta.when_to_use.lower()}'
        ),
        recommend_overview_split=token_count > meta.complexity_budget.max_nodes,
    )
