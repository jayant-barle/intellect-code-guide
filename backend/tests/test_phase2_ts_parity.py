"""Cross-language Phase 2 parity tests across all 54 diagram types."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from app.diagrams.layouts import build_sample_document
from app.diagrams.renderer import render_diagram
from app.diagrams.tokens import DEFAULT_PROFILES
from app.models.diagram import DIAGRAM_TYPE_IDS, AnimationConfig

REPO_ROOT = Path(__file__).resolve().parents[2]


def _run_ts_phase2_snapshot() -> dict:
    script = (
        "import { DIAGRAM_TYPE_IDS } from './src/lib/diagram/types.ts';\n"
        "import { buildSampleDocument } from './src/lib/diagram/layouts.ts';\n"
        "import { renderDiagram } from './src/lib/diagram/renderer.ts';\n"
        "import { DEFAULT_PROFILES } from './src/lib/diagram/tokens.ts';\n"
        "const samples = {};\n"
        "for (const id of DIAGRAM_TYPE_IDS) {\n"
        "  const doc = buildSampleDocument(id);\n"
        "  const r = renderDiagram(doc, DEFAULT_PROFILES[0]);\n"
        "  samples[id] = {\n"
        "    layout: r.layout,\n"
        "    svg: r.svg,\n"
        "    html: r.html,\n"
        "  };\n"
        "}\n"
        "const stepDoc = {\n"
        "  ...buildSampleDocument('architecture'),\n"
        "  animation: { mode: 'step', stepDurationMs: 480, holdDurationMs: 720 },\n"
        "};\n"
        "const stepRendered = renderDiagram(stepDoc, DEFAULT_PROFILES[2]);\n"
        "console.log(JSON.stringify({ samples, stepHtml: stepRendered.html }));\n"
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


def test_all_54_types_exact_layout_svg_and_html_parity_with_ts() -> None:
    ts = _run_ts_phase2_snapshot()

    for type_id in DIAGRAM_TYPE_IDS:
        doc = build_sample_document(type_id)
        py_rendered = render_diagram(doc, DEFAULT_PROFILES[0])
        py_layout = py_rendered.layout.model_dump(by_alias=True, exclude_none=True)
        ts_entry = ts["samples"][type_id]

        assert py_layout == ts_entry["layout"], f"Layout mismatch for {type_id}"
        assert py_rendered.svg == ts_entry["svg"], f"SVG mismatch for {type_id}"
        assert py_rendered.html == ts_entry["html"], f"HTML mismatch for {type_id}"

    step_doc = build_sample_document("architecture").model_copy(
        update={
            "animation": AnimationConfig(mode="step", step_duration_ms=480, hold_duration_ms=720)
        }
    )
    py_step = render_diagram(step_doc, DEFAULT_PROFILES[2])
    assert py_step.html == ts["stepHtml"]
