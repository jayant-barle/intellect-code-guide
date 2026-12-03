"""Cross-language Phase 4 parity tests against importers.ts and exporter.ts."""

from __future__ import annotations

import base64
import json
import subprocess
from pathlib import Path

from app.diagrams.exporters import export_diagram
from app.diagrams.importers import import_diagram
from app.diagrams.layouts import build_sample_document
from app.diagrams.tokens import DEFAULT_PROFILES

REPO_ROOT = Path(__file__).resolve().parents[2]

_MERMAID_SRC = (
    "flowchart TD\n"
    "  subgraph Core\n"
    "    A[API Gateway] -->|JSON| B{Auth Valid?}\n"
    "  end\n"
    "  B -->|Yes| C[Postgres DB]"
)

_DRAWIO_SRC = (
    "<mxfile><diagram><mxGraphModel><root>"
    '<mxCell id="0"/><mxCell id="1" parent="0"/>'
    '<mxCell id="n1" value="Client" style="shape=umlActor;" vertex="1" parent="1">'
    '<mxGeometry x="20" y="40" width="80" height="60" as="geometry"/></mxCell>'
    '<mxCell id="n2" value="Postgres" style="shape=cylinder;" vertex="1" parent="1">'
    '<mxGeometry x="240" y="40" width="100" height="60" as="geometry"/></mxCell>'
    '<mxCell id="e1" value="SQL" style="dashed=1;" edge="1" source="n1" target="n2" parent="1"/>'
    "</root></mxGraphModel></diagram></mxfile>"
)

_EXCALIDRAW_SRC = json.dumps(
    {
        "elements": [
            {"id": "r1", "type": "rectangle"},
            {"id": "t1", "type": "text", "containerId": "r1", "text": "API Server"},
            {"id": "r2", "type": "diamond"},
            {"id": "t2", "type": "text", "containerId": "r2", "text": "Cache Hit?"},
            {
                "id": "a1",
                "type": "arrow",
                "startBinding": {"elementId": "r1"},
                "endBinding": {"elementId": "r2"},
            },
        ]
    }
)

_PLANTUML_SRC = (
    '@startuml\nactor User\ndatabase "Orders DB" as db\nUser -> db : Query orders\n@enduml'
)


def _run_ts_phase4_snapshot() -> dict:
    payload = {
        "mermaid": _MERMAID_SRC,
        "drawio": _DRAWIO_SRC,
        "excalidraw": _EXCALIDRAW_SRC,
        "plantuml": _PLANTUML_SRC,
    }
    script = (
        "import { importDiagram } from './src/lib/diagram/importers.ts';\n"
        "import { exportDiagram } from './src/lib/diagram/exporter.ts';\n"
        "import { buildSampleDocument } from './src/lib/diagram/layouts.ts';\n"
        "import { DEFAULT_PROFILES } from './src/lib/diagram/tokens.ts';\n"
        f"const sources = {json.dumps(payload)};\n"
        "const imports = Object.fromEntries(\n"
        "  Object.entries(sources).map(([fmt, src]) => [fmt, importDiagram(fmt, src)]),\n"
        ");\n"
        "const doc = buildSampleDocument('architecture');\n"
        "const exports = {};\n"
        "for (const fmt of ['html', 'svg', 'json', 'pdf', 'png']) {\n"
        "  const res = exportDiagram(doc, DEFAULT_PROFILES[0], fmt);\n"
        "  exports[fmt] = {\n"
        "    format: res.format,\n"
        "    filename: res.filename,\n"
        "    mimeType: res.mimeType,\n"
        "    content: typeof res.content === 'string' "
        "? res.content : Buffer.from(res.content).toString('base64'),\n"
        "    isBinary: typeof res.content !== 'string',\n"
        "    blockRegistry: res.blockRegistry,\n"
        "  };\n"
        "}\n"
        "console.log(JSON.stringify({ imports, exports }));\n"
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


def test_importers_and_exporters_exact_parity_with_typescript() -> None:
    ts = _run_ts_phase4_snapshot()

    sources = {
        "mermaid": _MERMAID_SRC,
        "drawio": _DRAWIO_SRC,
        "excalidraw": _EXCALIDRAW_SRC,
        "plantuml": _PLANTUML_SRC,
    }
    for fmt, src in sources.items():
        py_imp = import_diagram(fmt, src).model_dump(by_alias=True, exclude_none=True)  # type: ignore[arg-type]
        assert py_imp == ts["imports"][fmt], f"Import parity mismatch for {fmt}"

    doc = build_sample_document("architecture")
    for fmt in ("html", "svg", "json", "pdf", "png"):
        py_exp = export_diagram(doc, DEFAULT_PROFILES[0], fmt)
        ts_exp = ts["exports"][fmt]
        assert py_exp.format == ts_exp["format"]
        assert py_exp.filename == ts_exp["filename"]
        assert py_exp.mime_type == ts_exp["mimeType"]
        assert (
            py_exp.block_registry.model_dump(by_alias=True, exclude_none=True)
            == (ts_exp["blockRegistry"])
        )
        if fmt == "png":
            # TS synchronous exportDiagram returns an SVG fallback payload (browser uses Canvas);
            # Python backend produces genuine rasterized PNG bytes with matching metadata.
            assert isinstance(py_exp.content, bytes)
            assert py_exp.content.startswith(b"\x89PNG\r\n\x1a\n")
        elif ts_exp["isBinary"]:
            assert isinstance(py_exp.content, bytes)
            assert base64.b64encode(py_exp.content).decode("ascii") == ts_exp["content"]
        else:
            assert py_exp.content == ts_exp["content"]
