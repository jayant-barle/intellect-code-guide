"""Workspace-sandboxed diagram tools ported from src/lib/diagram/tools.ts."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any

from app.diagrams.exporters import ExportFormat, export_diagram
from app.diagrams.tokens import DEFAULT_PROFILES
from app.diagrams.validator import render_and_validate_with_auto_fix, sanitize_svg_safety
from app.models.diagram import DiagramDocument
from app.models.profile import DesignProfile
from app.models.validation import ValidationFinding


def resolve_safe_workspace_path(workspace_root: str | Path, target_path: str) -> Path:
    """Enforces strict workspace-root sandboxing for all file-operating diagram tools."""
    if not target_path or "\x00" in target_path:
        raise ValueError("Invalid file path.")
    root = Path(workspace_root).resolve()
    resolved = (root / target_path).resolve()
    try:
        resolved.relative_to(root)
    except ValueError as err:
        raise ValueError(
            f'Path traversal rejected: "{target_path}" escapes workspace root.'
        ) from err
    return resolved


def _load_diagram_json(file_path: Path) -> DiagramDocument:
    raw = file_path.read_text(encoding="utf-8")
    return DiagramDocument.model_validate(json.loads(raw))


def diagram_check_tool(
    workspace_root: str | Path,
    target_path: str,
    profile: DesignProfile | None = None,
) -> dict[str, Any]:
    prof = profile if profile is not None else DEFAULT_PROFILES[0]
    safe_path = resolve_safe_workspace_path(workspace_root, target_path)
    if not safe_path.exists():
        raise FileNotFoundError(f"File not found: {target_path}")

    ext = safe_path.suffix.lower()
    if ext in (".svg", ".html"):
        content = safe_path.read_text(encoding="utf-8")
        safety = sanitize_svg_safety(content)
        has_a11y = "<title>" in content and 'role="img"' in content
        findings = list(safety.findings)
        if not has_a11y:
            findings.append(
                ValidationFinding(
                    id="a11y-check",
                    category="accessibility",
                    severity="warning",
                    message='Diagram missing <title> or role="img".',
                    suggestion="Re-render through PyLens Diagram Engine.",
                    auto_fixable=True,
                )
            )
        return {
            "file": target_path,
            "valid": safety.safe and has_a11y,
            "findings": [f.model_dump(by_alias=True, exclude_none=True) for f in findings],
        }

    doc = _load_diagram_json(safe_path)
    res = render_and_validate_with_auto_fix(doc, prof)
    return {
        "file": target_path,
        **res.report.model_dump(by_alias=True, exclude_none=True),
    }


def diagram_render_tool(
    workspace_root: str | Path,
    input_path: str,
    output_path: str,
    profile: DesignProfile | None = None,
) -> dict[str, Any]:
    prof = profile if profile is not None else DEFAULT_PROFILES[0]
    safe_in = resolve_safe_workspace_path(workspace_root, input_path)
    safe_out = resolve_safe_workspace_path(workspace_root, output_path)
    doc = _load_diagram_json(safe_in)
    res = render_and_validate_with_auto_fix(doc, prof)
    safe_out.parent.mkdir(parents=True, exist_ok=True)
    is_svg = safe_out.suffix.lower() == ".svg"
    safe_out.write_text(res.rendered.svg if is_svg else res.rendered.html, encoding="utf-8")
    return {
        "outputPath": output_path,
        "valid": res.report.valid,
        "score": res.report.score,
        "appliedFixes": res.applied_fixes,
    }


def diagram_export_tool(
    workspace_root: str | Path,
    input_path: str,
    output_path: str,
    format_name: ExportFormat,
    profile: DesignProfile | None = None,
) -> dict[str, Any]:
    prof = profile if profile is not None else DEFAULT_PROFILES[0]
    safe_in = resolve_safe_workspace_path(workspace_root, input_path)
    safe_out = resolve_safe_workspace_path(workspace_root, output_path)
    doc = _load_diagram_json(safe_in)
    result = export_diagram(doc, prof, format_name)
    safe_out.parent.mkdir(parents=True, exist_ok=True)
    if isinstance(result.content, bytes):
        safe_out.write_bytes(result.content)
    else:
        safe_out.write_text(result.content, encoding="utf-8")
    return {
        "outputPath": output_path,
        "format": result.format,
        "mimeType": result.mime_type,
    }


def diagram_doctor_tool(workspace_root: str | Path) -> dict[str, Any]:
    root = Path(workspace_root).resolve()
    has_pyproject = (root / "backend" / "pyproject.toml").is_file() or (
        root / "pyproject.toml"
    ).is_file()
    has_diagram_dir = (root / "backend" / "app" / "diagrams").is_dir() or (
        root / "app" / "diagrams"
    ).is_dir()
    has_ai_key = bool(
        os.environ.get("LOVABLE_API_KEY")
        or os.environ.get("OPENAI_API_KEY")
        or os.environ.get("GEMINI_API_KEY")
    )
    return {
        "ok": has_pyproject and has_diagram_dir,
        "pythonVersion": sys.version.split()[0],
        "workspaceRoot": str(root),
        "diagramEngineInstalled": has_diagram_dir,
        "aiGatewayConfigured": has_ai_key,
        "fallbackMode": "ai-with-local-fallback" if has_ai_key else "deterministic-local-only",
    }
