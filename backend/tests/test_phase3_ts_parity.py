"""Cross-language Phase 3 parity tests against src/lib/diagram/validator.ts."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from app.diagrams.layouts import build_sample_document
from app.diagrams.tokens import DEFAULT_PROFILES
from app.diagrams.validator import (
    render_and_validate_with_auto_fix,
    sanitize_svg_safety,
    validate_raw_geometry,
)
from app.models.diagram import (
    DIAGRAM_TYPE_IDS,
    Point2D,
    PositionedEdge,
    PositionedLabelMask,
    PositionedRect,
)

REPO_ROOT = Path(__file__).resolve().parents[2]


def _run_ts_phase3_snapshot() -> dict:
    script = (
        "import { DIAGRAM_TYPE_IDS } from './src/lib/diagram/types.ts';\n"
        "import { buildSampleDocument } from './src/lib/diagram/layouts.ts';\n"
        "import { DEFAULT_PROFILES } from './src/lib/diagram/tokens.ts';\n"
        "import {\n"
        "  renderAndValidateWithAutoFix,\n"
        "  sanitizeSvgSafety,\n"
        "  validateRawGeometry,\n"
        "} from './src/lib/diagram/validator.ts';\n"
        "const reports = {};\n"
        "for (const id of DIAGRAM_TYPE_IDS) {\n"
        "  const res = renderAndValidateWithAutoFix("
        "buildSampleDocument(id), DEFAULT_PROFILES[0]);\n"
        "  reports[id] = { report: res.report, appliedFixes: res.appliedFixes };\n"
        "}\n"
        "const rawFindings = validateRawGeometry(\n"
        "  [\n"
        "    { id: 'a', label: 'Service A', kind: 'service', "
        "x: 10, y: 10, width: 140, height: 60 },\n"
        "    { id: 'b', label: 'Service B', kind: 'service', "
        "x: 80, y: 30, width: 140, height: 60 },\n"
        "    { id: 'c', label: 'Outside', kind: 'service', "
        "x: 950, y: 10, width: 140, height: 60 },\n"
        "  ],\n"
        "  [\n"
        "    {\n"
        "      id: 'e1', from: 'a', to: 'b',\n"
        "      points: [{ x: 100, y: 100 }, { x: 250, y: 200 }],\n"
        "      pathD: 'M 100 100 L 250 200', role: 'default', style: 'solid',\n"
        "      labelMask: { id: 'm1', text: 'Calls', "
        "x: 20, y: 20, width: 40, height: 14, edgeId: 'e1' },\n"
        "    },\n"
        "  ],\n"
        "  1000, 600\n"
        ");\n"
        "const dirty = '<svg><script>alert(1)</script><rect onclick=\"x()\"/></svg>';\n"
        "const safety = sanitizeSvgSafety(dirty);\n"
        "console.log(JSON.stringify({ reports, rawFindings, safety }));\n"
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


def test_validator_exact_parity_with_typescript_across_all_54_types() -> None:
    ts = _run_ts_phase3_snapshot()

    for type_id in DIAGRAM_TYPE_IDS:
        py_res = render_and_validate_with_auto_fix(
            build_sample_document(type_id), DEFAULT_PROFILES[0]
        )
        py_report = py_res.report.model_dump(by_alias=True, exclude_none=True)
        assert py_report == ts["reports"][type_id]["report"], f"Report mismatch for {type_id}"
        assert py_res.applied_fixes == ts["reports"][type_id]["appliedFixes"]

    py_raw = [
        f.model_dump(by_alias=True, exclude_none=True)
        for f in validate_raw_geometry(
            [
                PositionedRect(
                    id="a", label="Service A", kind="service", x=10, y=10, width=140, height=60
                ),
                PositionedRect(
                    id="b", label="Service B", kind="service", x=80, y=30, width=140, height=60
                ),
                PositionedRect(
                    id="c", label="Outside", kind="service", x=950, y=10, width=140, height=60
                ),
            ],
            [
                PositionedEdge(
                    id="e1",
                    from_node="a",
                    to="b",
                    points=[Point2D(x=100, y=100), Point2D(x=250, y=200)],
                    path_d="M 100 100 L 250 200",
                    role="default",
                    style="solid",
                    label_mask=PositionedLabelMask(
                        id="m1", text="Calls", x=20, y=20, width=40, height=14, edge_id="e1"
                    ),
                )
            ],
            1000,
            600,
        )
    ]
    assert py_raw == ts["rawFindings"]

    py_safety = sanitize_svg_safety('<svg><script>alert(1)</script><rect onclick="x()"/></svg>')
    assert py_safety.safe == ts["safety"]["safe"]
    assert py_safety.sanitized == ts["safety"]["sanitized"]
    assert [f.model_dump(by_alias=True, exclude_none=True) for f in py_safety.findings] == ts[
        "safety"
    ]["findings"]
