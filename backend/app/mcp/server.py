"""JSON-RPC 2.0 stdio MCP server ported from src/lib/diagram/mcp-server.ts."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from app.mcp.tools import (
    diagram_check_tool,
    diagram_doctor_tool,
    diagram_export_tool,
    diagram_render_tool,
)

TOOLS: list[dict[str, Any]] = [
    {
        "name": "diagram_check",
        "description": (
            "Validate a diagram JSON/SVG/HTML file for geometry, accessibility, and SVG safety."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {"path": {"type": "string"}},
            "required": ["path"],
        },
    },
    {
        "name": "diagram_render",
        "description": "Render a diagram JSON file to standalone HTML or SVG with auto-fix.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "inputPath": {"type": "string"},
                "outputPath": {"type": "string"},
            },
            "required": ["inputPath", "outputPath"],
        },
    },
    {
        "name": "diagram_export",
        "description": "Export a diagram JSON file to html, svg, pdf, or json.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "inputPath": {"type": "string"},
                "outputPath": {"type": "string"},
                "format": {"type": "string", "enum": ["html", "svg", "pdf", "json"]},
            },
            "required": ["inputPath", "outputPath", "format"],
        },
    },
    {
        "name": "diagram_doctor",
        "description": "Diagnose PyLens Diagram Engine environment and AI configuration.",
        "inputSchema": {"type": "object", "properties": {}},
    },
]


def handle_request(
    msg: dict[str, Any],
    workspace_root: str | Path | None = None,
) -> dict[str, Any]:
    root = workspace_root if workspace_root is not None else Path.cwd()
    method = msg.get("method", "")
    params = msg.get("params") or {}

    if method == "initialize":
        return {
            "protocolVersion": "2024-11-05",
            "serverInfo": {"name": "pylens-diagram-mcp", "version": "1.5.0"},
            "capabilities": {"tools": {}},
        }
    if method == "tools/list":
        return {"tools": TOOLS}
    if method == "tools/call":
        name = str(params.get("name") or "")
        args = params.get("arguments") or {}
        if name == "diagram_check":
            data: Any = diagram_check_tool(root, args["path"])
        elif name == "diagram_render":
            data = diagram_render_tool(root, args["inputPath"], args["outputPath"])
        elif name == "diagram_export":
            data = diagram_export_tool(root, args["inputPath"], args["outputPath"], args["format"])
        elif name == "diagram_doctor":
            data = diagram_doctor_tool(root)
        else:
            raise ValueError(f"Unknown tool: {name}")
        return {"content": [{"type": "text", "text": json.dumps(data, indent=2)}]}
    return {}


def main() -> None:
    root = Path.cwd()
    for line in sys.stdin:
        stripped = line.strip()
        if not stripped:
            continue
        try:
            req = json.loads(stripped)
            result = handle_request(req, root)
            if "id" in req and req["id"] is not None:
                sys.stdout.write(
                    json.dumps({"jsonrpc": "2.0", "id": req["id"], "result": result}) + "\n"
                )
                sys.stdout.flush()
        except Exception as err:  # noqa: BLE001
            sys.stdout.write(
                json.dumps(
                    {
                        "jsonrpc": "2.0",
                        "id": None,
                        "error": {"code": -32000, "message": str(err)},
                    }
                )
                + "\n"
            )
            sys.stdout.flush()


if __name__ == "__main__":
    main()
