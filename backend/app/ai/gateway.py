"""AI Gateway integration with deterministic local fallback."""

from __future__ import annotations

import json
import logging
import os
import re
from dataclasses import dataclass
from typing import Literal

import httpx

from app.ai.intent import IntentResult, detect_diagram_intent
from app.ai.local_generator import generate_diagram_locally
from app.diagrams.registry import get_diagram_type
from app.diagrams.renderer import RenderedDiagram
from app.diagrams.tokens import DEFAULT_PROFILES
from app.diagrams.validator import render_and_validate_with_auto_fix
from app.models.diagram import DiagramDocument, DiagramTypeId
from app.models.profile import DesignProfile
from app.models.validation import ValidationReport

logger = logging.getLogger(__name__)

LOVABLE_GATEWAY_URL = "https://ai.gateway.lovable.dev/v1/chat/completions"
ANALYSIS_MODEL = "google/gemini-3.6-flash"
_FENCE_RE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE | re.MULTILINE)


@dataclass
class GenerateResult:
    document: DiagramDocument
    intent: IntentResult
    source: Literal["ai", "local"]
    rendered: RenderedDiagram
    report: ValidationReport
    applied_fixes: list[str]


def _get_configured_api_key() -> str | None:
    return (
        os.environ.get("LOVABLE_API_KEY")
        or os.environ.get("OPENAI_API_KEY")
        or os.environ.get("GEMINI_API_KEY")
    )


def _strip_json_fences(raw: str) -> str:
    cleaned = _FENCE_RE.sub("", raw).strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end > start:
        return cleaned[start : end + 1]
    return cleaned


async def generate_diagram_from_prompt(
    prompt: str,
    *,
    preferred_type: DiagramTypeId | None = None,
    profile: DesignProfile | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> GenerateResult:
    prof = profile if profile is not None else DEFAULT_PROFILES[0]
    intent = detect_diagram_intent(prompt, preferred_type)
    api_key = _get_configured_api_key()

    doc: DiagramDocument | None = None
    source: Literal["ai", "local"] = "local"

    if api_key:
        try:
            meta = get_diagram_type(intent.selected_type)
            system_msg = (
                "You are a senior software architect creating clean, concise semantic diagram "
                "models. Keep node count <= 10 for clarity, mark 1-2 focal nodes, and return "
                "strict JSON matching the schema."
            )
            user_msg = (
                f'Create a "{meta.id}" ({meta.name}) diagram for: "{prompt}".\n'
                f"Type guidance: {meta.description}\n"
                "Include meaningful labels, semantic node kinds (service, database, api, user, "
                "server, external, queue, cache, decision), and an explanation of why this "
                "visualization fits."
            )
            payload = {
                "model": ANALYSIS_MODEL,
                "messages": [
                    {"role": "system", "content": system_msg},
                    {"role": "user", "content": user_msg},
                ],
                "response_format": {"type": "json_object"},
            }
            headers = {
                "Lovable-API-Key": api_key,
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            }
            async with httpx.AsyncClient(timeout=20.0, transport=transport) as client:
                resp = await client.post(LOVABLE_GATEWAY_URL, json=payload, headers=headers)
                resp.raise_for_status()
                body = resp.json()
            raw_content = body["choices"][0]["message"]["content"]
            parsed = json.loads(_strip_json_fences(raw_content))
            parsed["type"] = intent.selected_type
            doc = DiagramDocument.model_validate(parsed)
            source = "ai"
        except Exception as err:  # noqa: BLE001
            logger.warning("[Diagram AI] Gateway failed, falling back to local generator: %s", err)

    if doc is None:
        doc = generate_diagram_locally(prompt, preferred_type)
        source = "local"

    result = render_and_validate_with_auto_fix(doc, prof)
    return GenerateResult(
        document=doc,
        intent=intent,
        source=source,
        rendered=result.rendered,
        report=result.report,
        applied_fixes=result.applied_fixes,
    )
