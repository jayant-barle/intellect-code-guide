"""Phase 5 tests for AI intent/generator/gateway, MCP tools/server, and CLI."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path

import httpx
import pytest

from app.ai import (
    detect_diagram_intent,
    generate_diagram_from_prompt,
    generate_diagram_locally,
)
from app.cli import main as cli_main
from app.diagrams.layouts import build_sample_document
from app.diagrams.tokens import DEFAULT_PROFILES
from app.diagrams.validator import render_and_validate_with_auto_fix
from app.mcp import (
    TOOLS,
    diagram_check_tool,
    diagram_doctor_tool,
    diagram_export_tool,
    diagram_render_tool,
    handle_request,
    resolve_safe_workspace_path,
)


def test_detects_diagram_intent_and_generates_locally() -> None:
    seq = detect_diagram_intent("Give me a sequence of a bearer call with token refresh on 401")
    assert seq.selected_type == "sequence"

    quad = detect_diagram_intent("I need a quadrant showing Q2 projects by impact vs effort")
    assert quad.selected_type == "quadrant"

    pkt = detect_diagram_intent("Show TCP header packet bitfield at 32-bit offsets")
    assert pkt.selected_type == "packet-structure"

    arch = detect_diagram_intent("Architecture of frontend, API gateway, Redis cache, and Postgres")
    assert arch.selected_type == "architecture"

    doc = generate_diagram_locally(
        "Make an architecture diagram: web client, api gateway, redis cache, postgres db"
    )
    assert doc.type == "architecture"
    assert len(doc.nodes) >= 4
    assert len(doc.edges) >= 3
    assert doc.explanation

    res = render_and_validate_with_auto_fix(doc, DEFAULT_PROFILES[0])
    assert res.report.valid is True
    assert "Postgres" in res.rendered.svg


def test_ai_gateway_mock_and_fallback(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("LOVABLE_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    offline = asyncio.run(generate_diagram_from_prompt("web client, api gateway, postgres db"))
    assert offline.source == "local"
    assert offline.report.valid is True

    monkeypatch.setenv("LOVABLE_API_KEY", "test-key")

    def _ok_handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["Lovable-API-Key"] == "test-key"
        ai_doc = {
            "type": "architecture",
            "title": "AI Generated Stack",
            "nodes": [
                {"id": "c", "label": "Client", "kind": "user"},
                {"id": "s", "label": "API", "kind": "api", "focal": True},
            ],
            "edges": [{"from": "c", "to": "s", "label": "HTTPS"}],
        }
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": f"```json\n{json.dumps(ai_doc)}\n```"}}]},
        )

    ai_res = asyncio.run(
        generate_diagram_from_prompt(
            "Client to API",
            transport=httpx.MockTransport(_ok_handler),
        )
    )
    assert ai_res.source == "ai"
    assert ai_res.document.title == "AI Generated Stack"

    def _fail_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(502, json={"error": "bad gateway"})

    fallback_res = asyncio.run(
        generate_diagram_from_prompt(
            "Client, API, DB",
            transport=httpx.MockTransport(_fail_handler),
        )
    )
    assert fallback_res.source == "local"


def test_mcp_tools_path_safety_and_cli(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="Path traversal rejected"):
        resolve_safe_workspace_path(tmp_path, "../etc/passwd")
    with pytest.raises(ValueError, match="Invalid file path"):
        resolve_safe_workspace_path(tmp_path, "foo\x00bar")

    doc = build_sample_document("architecture")
    (tmp_path / "arch.json").write_text(
        doc.model_dump_json(by_alias=True, exclude_none=True),
        encoding="utf-8",
    )

    rendered = diagram_render_tool(tmp_path, "arch.json", "out/arch.html")
    assert rendered["valid"] is True
    assert (tmp_path / "out/arch.html").is_file()

    checked = diagram_check_tool(tmp_path, "arch.json")
    assert checked["valid"] is True

    exported = diagram_export_tool(tmp_path, "arch.json", "out/arch.pdf", "pdf")
    assert exported["format"] == "pdf"
    assert (tmp_path / "out/arch.pdf").is_file()

    repo_root = Path(__file__).resolve().parents[2]
    doctor = diagram_doctor_tool(repo_root)
    assert doctor["ok"] is True
    assert doctor["diagramEngineInstalled"] is True

    init_res = handle_request({"method": "initialize"}, repo_root)
    assert init_res["serverInfo"]["name"] == "pylens-diagram-mcp"
    list_res = handle_request({"method": "tools/list"}, repo_root)
    assert len(list_res["tools"]) == len(TOOLS) == 4
    call_res = handle_request(
        {
            "method": "tools/call",
            "params": {"name": "diagram_check", "arguments": {"path": "arch.json"}},
        },
        tmp_path,
    )
    assert '"valid": true' in call_res["content"][0]["text"]

    assert cli_main(["doctor"], repo_root) == 0
    assert cli_main(["check", "arch.json"], tmp_path) == 0
    assert cli_main(["render", "arch.json", "out/cli.svg"], tmp_path) == 0
    assert cli_main(["export", "arch.json", "out/cli.json", "json"], tmp_path) == 0
    assert cli_main(["unknown"], tmp_path) == 1
