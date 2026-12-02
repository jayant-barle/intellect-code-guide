"""Cross-language Phase 5 parity tests against src/lib/diagram/ai.server.ts."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from app.ai import detect_diagram_intent, generate_diagram_locally

REPO_ROOT = Path(__file__).resolve().parents[2]

_PROMPTS = [
    "Give me a sequence of a bearer call with token refresh on 401",
    "I need a quadrant showing Q2 projects by impact vs effort",
    "Show TCP header packet bitfield at 32-bit offsets",
    "Make an architecture diagram: web client, api gateway, redis cache, postgres db",
]


def _run_ts_phase5_snapshot() -> dict:
    script = (
        "import { detectDiagramIntent, generateDiagramLocally } "
        "from './src/lib/diagram/ai.server.ts';\n"
        f"const prompts = {json.dumps(_PROMPTS)};\n"
        "const results = prompts.map((p) => ({\n"
        "  intent: detectDiagramIntent(p),\n"
        "  doc: generateDiagramLocally(p),\n"
        "}));\n"
        "console.log(JSON.stringify({ results }));\n"
    )
    proc = subprocess.run(
        ["node", "--experimental-strip-types", "--input-type=module", "-e", script],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    )
    return json.loads(proc.stdout)


def test_ai_intent_and_local_generator_parity_with_typescript() -> None:
    ts = _run_ts_phase5_snapshot()
    for prompt, expected in zip(_PROMPTS, ts["results"], strict=True):
        py_intent = detect_diagram_intent(prompt).model_dump(by_alias=True, exclude_none=True)
        py_doc = generate_diagram_locally(prompt).model_dump(by_alias=True, exclude_none=True)
        assert py_intent == expected["intent"]
        assert py_doc == expected["doc"]
