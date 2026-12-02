"""Command-line interface ported from scripts/diagram-cli.ts."""

from __future__ import annotations

import json
import sys
from pathlib import Path

from app.diagrams.exporters import ExportFormat
from app.mcp.tools import (
    diagram_check_tool,
    diagram_doctor_tool,
    diagram_export_tool,
    diagram_render_tool,
)


def main(
    argv: list[str] | None = None,
    workspace_root: str | Path | None = None,
) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    root = workspace_root if workspace_root is not None else Path.cwd()
    cmd = args[0] if args else ""
    rest = args[1:]

    try:
        if cmd == "doctor":
            print(json.dumps(diagram_doctor_tool(root), indent=2))
            return 0
        if cmd == "check" and len(rest) >= 1:
            res = diagram_check_tool(root, rest[0])
            print(json.dumps(res, indent=2))
            return 0 if res["valid"] else 1
        if cmd == "render" and len(rest) >= 2:
            print(json.dumps(diagram_render_tool(root, rest[0], rest[1]), indent=2))
            return 0
        if cmd == "export" and len(rest) >= 3:
            fmt: ExportFormat = rest[2]  # type: ignore[assignment]
            print(json.dumps(diagram_export_tool(root, rest[0], rest[1], fmt), indent=2))
            return 0
        print(
            "Usage: diagram_cli.py <doctor|check <file>|render <in> <out>|export <in> <out> <fmt>>",
            file=sys.stderr,
        )
        return 1
    except Exception as err:  # noqa: BLE001
        print(str(err), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
