"""Task 17: Edge-case cross-language parity tests across all 54 diagram types."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from app.diagrams.tokens import DEFAULT_PROFILES
from app.diagrams.validator import render_and_validate_with_auto_fix, validate_raw_geometry
from app.models.diagram import (
    DIAGRAM_TYPE_IDS,
    DiagramDocument,
    Point2D,
    PositionedEdge,
    PositionedLabelMask,
    PositionedRect,
)

REPO_ROOT = Path(__file__).resolve().parents[2]


def _build_edge_case_docs() -> list[tuple[str, dict]]:
    cases: list[tuple[str, dict]] = []

    # 1. Empty nodes/edges/series/packetFields across all 54 diagram types
    for type_id in DIAGRAM_TYPE_IDS:
        cases.append((f"empty:{type_id}", {"type": type_id, "title": f"Empty {type_id}"}))

    # 2. Large diagram (>15 nodes) across all 54 diagram types
    large_nodes = [
        {"id": f"n{i}", "label": f"Node {i}", "kind": "service", "value": (i + 1) * 5}
        for i in range(18)
    ]
    large_edges = [{"from": f"n{i}", "to": f"n{i + 1}"} for i in range(17)]
    for type_id in DIAGRAM_TYPE_IDS:
        cases.append(
            (
                f"large:{type_id}",
                {
                    "type": type_id,
                    "title": f"Large {type_id}",
                    "nodes": large_nodes,
                    "edges": large_edges,
                },
            )
        )

    # 3. Negative and zero numeric values
    for type_id in (
        "bar",
        "waterfall",
        "line",
        "scatter",
        "radar",
        "polar",
        "treemap",
        "unit-grid",
    ):
        cases.append(
            (
                f"neg_zero:{type_id}",
                {
                    "type": type_id,
                    "title": f"NegZero {type_id}",
                    "nodes": [
                        {"id": "a", "label": "Zero", "value": 0},
                        {"id": "b", "label": "Neg", "value": -25},
                        {"id": "c", "label": "Pos", "value": 40},
                    ],
                    "series": [
                        {
                            "name": "Delta",
                            "focal": True,
                            "values": [
                                {"label": "Zero", "value": 0},
                                {"label": "Neg", "value": -25},
                                {"label": "Pos", "value": 40},
                            ],
                        }
                    ],
                },
            )
        )

    # 4. Custom matrix
    for type_id in ("heatmap", "dp-security-matrix"):
        cases.append(
            (
                f"matrix:{type_id}",
                {
                    "type": type_id,
                    "title": f"Matrix {type_id}",
                    "matrix": {
                        "rows": ["R1", "R2"],
                        "cols": ["C1", "C2", "C3"],
                        "cells": [[0, 75, 100], ["R", "R/W", "—"]],
                    },
                },
            )
        )

    # 5. Custom quadrantAxes
    for type_id in ("quadrant", "wardley"):
        cases.append(
            (
                f"axes:{type_id}",
                {
                    "type": type_id,
                    "title": f"Axes {type_id}",
                    "quadrantAxes": {
                        "xLow": "Left",
                        "xHigh": "Right",
                        "yLow": "Bottom",
                        "yHigh": "Top",
                    },
                    "nodes": [
                        {"id": "q1", "label": "Item 1", "x": 20, "y": 80, "focal": True},
                        {"id": "q2", "label": "Item 2", "x": 85, "y": 15},
                    ],
                },
            )
        )

    # 6. Long titles & overflowing node labels
    cases.append(
        (
            "long:loop",
            {
                "type": "loop",
                "title": "Extremely Long Flywheel Title That Must Be Truncated Cleanly",
                "nodes": [
                    {"id": "l1", "label": "Very Long Step One Label Exceeding Box"},
                    {"id": "l2", "label": "Step Two"},
                ],
            },
        )
    )
    cases.append(
        (
            "long:architecture",
            {
                "type": "architecture",
                "title": "Long Labels AutoFix",
                "nodes": [
                    {
                        "id": "a1",
                        "label": "Extremely Long Microservice Gateway Name Exceeding Width",
                    },
                    {"id": "a2", "label": "DB"},
                ],
                "edges": [{"from": "a1", "to": "a2", "label": "VeryLongConnectorLabelTextHere"}],
            },
        )
    )

    return cases


def _run_ts_edge_cases(cases: list[tuple[str, dict]]) -> dict[str, dict]:
    payload = [{"key": k, "doc": d} for k, d in cases]
    script = (
        "import fs from 'node:fs';\n"
        "import { diagramDocumentSchema } from './src/lib/diagram/types.ts';\n"
        "import { DEFAULT_PROFILES } from './src/lib/diagram/tokens.ts';\n"
        "import { renderAndValidateWithAutoFix } from './src/lib/diagram/validator.ts';\n"
        "const cases = JSON.parse(fs.readFileSync(0, 'utf8'));\n"
        "const out = {};\n"
        "for (const c of cases) {\n"
        "  const doc = diagramDocumentSchema.parse(c.doc);\n"
        "  const res = renderAndValidateWithAutoFix(doc, DEFAULT_PROFILES[0]);\n"
        "  out[c.key] = {\n"
        "    svg: res.rendered.svg,\n"
        "    report: res.report,\n"
        "    appliedFixes: res.appliedFixes,\n"
        "  };\n"
        "}\n"
        "console.log(JSON.stringify(out));\n"
    )
    proc = subprocess.run(
        ["node", "--experimental-strip-types", "--input-type=module", "-e", script],
        cwd=REPO_ROOT,
        input=json.dumps(payload),
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    )
    return json.loads(proc.stdout)


def test_edge_case_parity_across_all_54_diagram_types() -> None:
    cases = _build_edge_case_docs()
    ts_out = _run_ts_edge_cases(cases)

    for key, raw_doc in cases:
        doc = DiagramDocument.model_validate(raw_doc)
        py_res = render_and_validate_with_auto_fix(doc, DEFAULT_PROFILES[0])
        py_report = py_res.report.model_dump(by_alias=True, exclude_none=True)
        expected = ts_out[key]

        assert py_res.rendered.svg == expected["svg"], f"SVG mismatch for {key}"
        assert py_report == expected["report"], f"Report mismatch for {key}"
        assert py_res.applied_fixes == expected["appliedFixes"], f"Fixes mismatch for {key}"


def test_connector_edge_case_parity_across_diagram_types() -> None:
    connector_cases: list[tuple[str, dict]] = [
        (
            "conn:missing_refs",
            {
                "type": "architecture",
                "title": "Missing Refs",
                "nodes": [{"id": "a", "label": "API"}],
                "edges": [
                    {"from": "a", "to": "ghost", "label": "Dangling"},
                    {"from": "ghost", "to": "a"},
                ],
            },
        ),
        (
            "conn:self_ref_arch",
            {
                "type": "architecture",
                "title": "Self Ref",
                "nodes": [{"id": "a", "label": "Worker"}],
                "edges": [{"from": "a", "to": "a", "label": "Retry", "style": "dashed"}],
            },
        ),
        (
            "conn:self_ref_seq",
            {
                "type": "sequence",
                "title": "Seq Self Call",
                "nodes": [{"id": "a", "label": "Auth"}],
                "edges": [{"from": "a", "to": "a", "label": "Validate JWT"}],
            },
        ),
        (
            "conn:multi_bidir",
            {
                "type": "flowchart",
                "title": "Multi & Bidir",
                "nodes": [
                    {"id": "a", "label": "Client"},
                    {"id": "b", "label": "Gateway"},
                ],
                "edges": [
                    {"from": "a", "to": "b", "label": "Req 1", "bidirectional": True},
                    {"from": "a", "to": "b", "label": "Req 2", "role": "accent"},
                    {"from": "b", "to": "a", "label": "Resp", "style": "dotted"},
                ],
            },
        ),
        (
            "conn:long_label",
            {
                "type": "architecture",
                "title": "Long Connector Label",
                "nodes": [
                    {"id": "a", "label": "Producer"},
                    {"id": "b", "label": "Consumer"},
                ],
                "edges": [
                    {
                        "from": "a",
                        "to": "b",
                        "label": "ExtremelyLongConnectorLabelExceedingTwentySixChars",
                    }
                ],
            },
        ),
        (
            "conn:empty_edges",
            {
                "type": "state",
                "title": "No Connectors",
                "nodes": [{"id": "s1", "label": "Idle"}, {"id": "s2", "label": "Done"}],
                "edges": [],
            },
        ),
        (
            "conn:cycle",
            {
                "type": "state",
                "title": "Cycle",
                "nodes": [
                    {"id": "s1", "label": "Init"},
                    {"id": "s2", "label": "Run"},
                    {"id": "s3", "label": "Wait"},
                ],
                "edges": [
                    {"from": "s1", "to": "s2", "label": "start"},
                    {"from": "s2", "to": "s3", "label": "pause"},
                    {"from": "s3", "to": "s1", "label": "reset"},
                ],
            },
        ),
        (
            "conn:sankey_zero",
            {
                "type": "sankey",
                "title": "Sankey Zero Value",
                "nodes": [{"id": "a", "label": "In"}, {"id": "b", "label": "Out"}],
                "edges": [{"from": "a", "to": "b", "value": 0, "label": "0%"}],
            },
        ),
    ]

    ts_out = _run_ts_edge_cases(connector_cases)
    for key, raw_doc in connector_cases:
        doc = DiagramDocument.model_validate(raw_doc)
        py_res = render_and_validate_with_auto_fix(doc, DEFAULT_PROFILES[0])
        py_report = py_res.report.model_dump(by_alias=True, exclude_none=True)
        expected = ts_out[key]

        assert py_res.rendered.svg == expected["svg"], f"SVG mismatch for {key}"
        assert py_report == expected["report"], f"Report mismatch for {key}"
        assert py_res.applied_fixes == expected["appliedFixes"], f"Fixes mismatch for {key}"


def test_raw_connector_geometry_validation_parity() -> None:
    nodes = [
        PositionedRect(id="n1", label="Gateway", kind="api", x=200, y=100, width=140, height=60),
    ]
    edges = [
        PositionedEdge(
            id="e_diag",
            from_node="a",
            to="b",
            points=[Point2D(x=100, y=100), Point2D(x=250, y=200)],
            path_d="M 100 100 L 250 200",
            role="default",
            style="solid",
            label_mask=PositionedLabelMask(
                id="m1", text="Calls", x=210, y=110, width=50, height=14, edge_id="e_diag"
            ),
        ),
        PositionedEdge(
            id="e_crowd",
            from_node="c",
            to="d",
            points=[Point2D(x=102, y=102), Point2D(x=102, y=220)],
            path_d="M 102 102 L 102 220",
            role="default",
            style="solid",
        ),
        PositionedEdge(
            id="e_cross",
            from_node="e",
            to="f",
            points=[Point2D(x=50, y=150), Point2D(x=200, y=150)],
            path_d="M 50 150 L 200 150",
            role="default",
            style="solid",
        ),
        PositionedEdge(
            id="e_zero",
            from_node="g",
            to="h",
            points=[Point2D(x=500, y=500), Point2D(x=500, y=500)],
            path_d="M 500 500 L 500 500",
            role="default",
            style="solid",
        ),
    ]
    py_findings = [
        f.model_dump(by_alias=True, exclude_none=True)
        for f in validate_raw_geometry(nodes, edges, 1000, 600)
    ]

    ts_payload = {
        "nodes": [n.model_dump(by_alias=True, exclude_none=True) for n in nodes],
        "edges": [e.model_dump(by_alias=True, exclude_none=True) for e in edges],
    }
    script = (
        "import fs from 'node:fs';\n"
        "import { validateRawGeometry } from './src/lib/diagram/validator.ts';\n"
        "const data = JSON.parse(fs.readFileSync(0, 'utf8'));\n"
        "console.log(JSON.stringify(validateRawGeometry(data.nodes, data.edges, 1000, 600)));\n"
    )
    proc = subprocess.run(
        ["node", "--experimental-strip-types", "--input-type=module", "-e", script],
        cwd=REPO_ROOT,
        input=json.dumps(ts_payload),
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    )
    ts_findings = json.loads(proc.stdout)
    assert py_findings == ts_findings
