"""FastAPI diagram API integration tests."""

from __future__ import annotations

import base64
import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.api.main import create_app
from app.diagrams.layouts import build_sample_document

client = TestClient(create_app())


def _sample_payload(diagram_type: str = "architecture") -> dict[str, object]:
    return build_sample_document(diagram_type).model_dump(by_alias=True, exclude_none=True)


def test_health_types_and_profiles_endpoints() -> None:
    health = client.get("/health")
    assert health.status_code == 200
    assert health.headers["content-type"].startswith("application/json")
    assert health.json() == {"ok": True, "version": "1.5.0"}

    all_types = client.get("/api/diagrams/types")
    assert all_types.status_code == 200
    types_payload = all_types.json()
    assert types_payload["total"] == 54
    assert len(types_payload["types"]) == 54

    searched = client.get("/api/diagrams/types", params={"q": "bitfield"})
    assert searched.status_code == 200
    assert any(t["id"] == "packet-structure" for t in searched.json()["types"])

    by_category = client.get("/api/diagrams/types", params={"category": "architecture-system"})
    assert by_category.status_code == 200
    assert by_category.json()["total"] > 0
    assert all(t["category"] == "architecture-system" for t in by_category.json()["types"])

    combined = client.get(
        "/api/diagrams/types", params={"category": "architecture-system", "q": "arch"}
    )
    assert combined.status_code == 200
    assert any(t["id"] == "architecture" for t in combined.json()["types"])

    bad_category = client.get("/api/diagrams/types", params={"category": "nonexistent"})
    assert bad_category.status_code == 422

    profiles = client.get("/api/diagrams/profiles")
    assert profiles.status_code == 200
    profiles_data = profiles.json()
    assert len(profiles_data["profiles"]) == 5
    assert "compact" in profiles_data["sizeDimensions"]
    assert "balanced" in profiles_data["detailBudgets"]


def test_request_validation_and_malformed_payloads() -> None:
    malformed = client.post(
        "/api/diagrams/render",
        content=b"{not-valid-json",
        headers={"content-type": "application/json"},
    )
    assert malformed.status_code == 422
    assert "Traceback" not in malformed.text

    unknown_type = client.post(
        "/api/diagrams/render",
        json={"document": {"id": "d1", "type": "unknown-diagram", "title": "Bad", "nodes": []}},
    )
    assert unknown_type.status_code == 422

    short_prompt = client.post("/api/diagrams/generate", json={"prompt": "a"})
    assert short_prompt.status_code == 422

    long_prompt = client.post("/api/diagrams/generate", json={"prompt": "x" * 4001})
    assert long_prompt.status_code == 422

    empty_import = client.post(
        "/api/diagrams/import",
        json={"format": "mermaid", "source": ""},
    )
    assert empty_import.status_code == 422

    bad_import_format = client.post(
        "/api/diagrams/import",
        json={"format": "graphviz", "source": "digraph { a -> b }"},
    )
    assert bad_import_format.status_code == 422

    bad_export_format = client.post(
        "/api/diagrams/export",
        json={"document": _sample_payload(), "format": "docx"},
    )
    assert bad_export_format.status_code == 422


def test_layout_render_validate_and_autofix_integration() -> None:
    doc_payload = _sample_payload("architecture")

    custom_profile = client.get("/api/diagrams/profiles").json()["profiles"][0]
    layout_res = client.post(
        "/api/diagrams/layout",
        json={"document": doc_payload, "profile": custom_profile},
    )
    assert layout_res.status_code == 200
    layout_data = layout_res.json()
    assert layout_data["width"] > 0
    assert layout_data["height"] > 0
    assert len(layout_data["nodes"]) == len(doc_payload["nodes"])  # type: ignore[arg-type]

    render_res = client.post("/api/diagrams/render", json={"document": doc_payload})
    assert render_res.status_code == 200
    render_data = render_res.json()
    assert render_data["svg"].startswith("<svg ")
    assert "<!doctype html>" in render_data["html"].lower()
    assert "blockRegistry" in render_data
    assert render_data["report"]["valid"] is True

    # Build a document with an overflowing label (>28 chars) and overlapping manual coords
    # to confirm /validate reports findings without mutating, while /autofix repairs them.
    flawed_doc = {
        "id": "flawed-1",
        "type": "flowchart",
        "title": "Flawed Flowchart",
        "nodes": [
            {
                "id": "n1",
                "label": "A" * 40,
                "x": 120,
                "y": 120,
                "width": 160,
                "height": 64,
            },
            {
                "id": "n2",
                "label": "Second Node",
                "x": 125,
                "y": 125,
                "width": 160,
                "height": 64,
            },
        ],
        "connectors": [{"id": "c1", "from": "n1", "to": "n2"}],
    }

    val_res = client.post("/api/diagrams/validate", json={"document": flawed_doc})
    assert val_res.status_code == 200
    val_report = val_res.json()
    finding_categories = {f["category"] for f in val_report["findings"]}
    assert "text-overflow" in finding_categories

    fix_res = client.post("/api/diagrams/autofix", json={"document": flawed_doc})
    assert fix_res.status_code == 200
    fix_data = fix_res.json()
    assert fix_data["report"]["valid"] is True
    assert len(fix_data["appliedFixes"]) >= 1
    assert "A" * 40 not in fix_data["svg"]


def test_import_formats_and_security_sanitization() -> None:
    mermaid = client.post(
        "/api/diagrams/import",
        json={"format": "mermaid", "source": "flowchart TD\nA[Client] --> B[API]"},
    )
    assert mermaid.status_code == 200
    assert mermaid.json()["ok"] is True
    assert len(mermaid.json()["document"]["nodes"]) == 2

    excalidraw_src = json.dumps(
        {
            "type": "excalidraw",
            "elements": [
                {
                    "id": "rect-1",
                    "type": "rectangle",
                    "x": 10,
                    "y": 20,
                    "width": 140,
                    "height": 60,
                },
                {
                    "id": "text-1",
                    "type": "text",
                    "containerId": "rect-1",
                    "text": "Gateway",
                    "x": 20,
                    "y": 35,
                    "width": 100,
                    "height": 20,
                },
            ],
        }
    )
    excalidraw = client.post(
        "/api/diagrams/import",
        json={"format": "excalidraw", "source": excalidraw_src, "title": "Imported Board"},
    )
    assert excalidraw.status_code == 200
    assert excalidraw.json()["ok"] is True
    assert excalidraw.json()["document"]["title"] == "Imported Board"

    plantuml = client.post(
        "/api/diagrams/import",
        json={"format": "plantuml", "source": "@startuml\nAlice -> Bob: Hello\n@enduml"},
    )
    assert plantuml.status_code == 200
    assert plantuml.json()["ok"] is True
    assert plantuml.json()["document"]["type"] == "sequence"

    xxe_drawio = client.post(
        "/api/diagrams/import",
        json={
            "format": "drawio",
            "source": '<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><mxfile/>',
        },
    )
    assert xxe_drawio.status_code == 200
    assert xxe_drawio.json()["ok"] is False
    assert any("XXE" in err for err in xxe_drawio.json()["errors"])

    malformed_drawio = client.post(
        "/api/diagrams/import",
        json={"format": "drawio", "source": "<not-drawio/>"},
    )
    assert malformed_drawio.status_code == 200
    assert malformed_drawio.json()["ok"] is False

    xss_drawio = client.post(
        "/api/diagrams/import",
        json={
            "format": "drawio",
            "source": (
                '<mxfile><diagram name="Test"><mxGraphModel><root>'
                '<mxCell id="0"/><mxCell id="1" parent="0"/>'
                '<mxCell id="2" value="Safe&lt;script&gt;alert(1)&lt;/script&gt;" '
                'vertex="1" parent="1"><mxGeometry x="0" y="0" width="120" height="60" '
                'as="geometry"/>'
                "</mxCell></root></mxGraphModel></diagram></mxfile>"
            ),
        },
    )
    assert xss_drawio.status_code == 200
    assert xss_drawio.json()["ok"] is True
    assert "<script" not in xss_drawio.json()["svg"].lower()


def test_export_all_supported_formats() -> None:
    doc_payload = _sample_payload("architecture")

    exp_html = client.post(
        "/api/diagrams/export",
        json={"document": doc_payload, "format": "html"},
    )
    assert exp_html.status_code == 200
    assert exp_html.json()["isBinary"] is False
    assert exp_html.json()["mimeType"] == "text/html;charset=utf-8"
    assert exp_html.json()["filename"].endswith(".html")
    assert "<!doctype html>" in exp_html.json()["content"].lower()

    exp_svg = client.post(
        "/api/diagrams/export",
        json={"document": doc_payload, "format": "svg"},
    )
    assert exp_svg.status_code == 200
    assert exp_svg.json()["isBinary"] is False
    assert exp_svg.json()["mimeType"] == "image/svg+xml;charset=utf-8"
    assert exp_svg.json()["content"].startswith("<?xml")
    assert "<script" not in exp_svg.json()["content"].lower()

    exp_json = client.post(
        "/api/diagrams/export",
        json={"document": doc_payload, "format": "json"},
    )
    assert exp_json.status_code == 200
    assert exp_json.json()["mimeType"] == "application/json;charset=utf-8"
    registry = json.loads(exp_json.json()["content"])
    assert registry["version"] == "1.0"
    assert registry["type"] == "architecture"

    exp_pdf = client.post(
        "/api/diagrams/export",
        json={"document": doc_payload, "format": "pdf"},
    )
    assert exp_pdf.status_code == 200
    assert exp_pdf.json()["isBinary"] is True
    assert exp_pdf.json()["mimeType"] == "application/pdf"
    pdf_bytes = base64.b64decode(exp_pdf.json()["content"])
    assert pdf_bytes.startswith(b"%PDF-1.4")

    exp_png = client.post(
        "/api/diagrams/export",
        json={"document": doc_payload, "format": "png"},
    )
    assert exp_png.status_code == 200
    assert exp_png.json()["isBinary"] is True
    assert exp_png.json()["mimeType"] == "image/png"
    png_bytes = base64.b64decode(exp_png.json()["content"])
    assert png_bytes.startswith(b"\x89PNG\r\n\x1a\n")
    assert png_bytes[12:16] == b"IHDR"


def test_generate_endpoint_local_ai_gateway_success_and_fallback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Local deterministic generation without API keys
    for env_key in ("LOVABLE_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY"):
        monkeypatch.delenv(env_key, raising=False)

    local_res = client.post(
        "/api/diagrams/generate",
        json={"prompt": "Architecture of web client, API gateway, Redis cache, Postgres DB"},
    )
    assert local_res.status_code == 200
    local_data = local_res.json()
    assert local_data["source"] == "local"
    assert local_data["document"]["type"] == "architecture"
    assert local_data["svg"].startswith("<svg ")
    assert local_data["report"]["valid"] is True

    # Mocked AI gateway returning valid structured diagram JSON
    ai_doc = {
        "id": "ai-arch-1",
        "type": "architecture",
        "title": "Mocked AI Architecture",
        "nodes": [
            {"id": "client", "label": "Web Client", "kind": "user"},
            {"id": "api", "label": "FastAPI", "kind": "service"},
        ],
        "connectors": [{"id": "c1", "from": "client", "to": "api", "label": "HTTPS"}],
    }
    monkeypatch.setenv("LOVABLE_API_KEY", "test-key")
    real_async_client = httpx.AsyncClient

    def _mock_success_client(*args: object, **kwargs: object) -> httpx.AsyncClient:
        transport = httpx.MockTransport(
            lambda request: httpx.Response(
                200,
                json={"choices": [{"message": {"content": json.dumps(ai_doc)}}]},
            )
        )
        kwargs["transport"] = transport
        return real_async_client(*args, **kwargs)  # type: ignore[arg-type]

    monkeypatch.setattr(httpx, "AsyncClient", _mock_success_client)
    ai_res = client.post(
        "/api/diagrams/generate",
        json={"prompt": "Generate mocked AI architecture", "preferredType": "architecture"},
    )
    assert ai_res.status_code == 200
    ai_data = ai_res.json()
    assert ai_data["source"] == "ai"
    assert ai_data["document"]["title"] == "Mocked AI Architecture"
    assert ai_data["svg"].startswith("<svg ")

    # Mocked AI gateway returning HTTP 502 -> automatic local fallback
    def _mock_failure_client(*args: object, **kwargs: object) -> httpx.AsyncClient:
        transport = httpx.MockTransport(
            lambda request: httpx.Response(502, json={"error": "upstream unavailable"})
        )
        kwargs["transport"] = transport
        return real_async_client(*args, **kwargs)  # type: ignore[arg-type]

    monkeypatch.setattr(httpx, "AsyncClient", _mock_failure_client)
    fallback_res = client.post(
        "/api/diagrams/generate",
        json={"prompt": "Flowchart for CI/CD build, test, and deploy pipeline"},
    )
    assert fallback_res.status_code == 200
    fallback_data = fallback_res.json()
    assert fallback_data["source"] == "local"
    assert fallback_data["svg"].startswith("<svg ")
    assert fallback_data["report"]["valid"] is True


def test_production_config_cors_size_limit_and_safe_errors(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Reject unsafe wildcard or empty CORS configuration at startup
    for bad_cors in ("*", "http://localhost:5173,*", "", "   ", "ftp://bad.example"):
        monkeypatch.setenv("PYLENS_CORS_ORIGINS", bad_cors)
        with pytest.raises(ValueError):
            create_app()

    monkeypatch.setenv("PYLENS_CORS_ORIGINS", "https://app.pylens.example")
    for bad_limit in ("not-an-int", "512"):
        monkeypatch.setenv("PYLENS_MAX_BODY_BYTES", bad_limit)
        with pytest.raises(ValueError):
            create_app()

    monkeypatch.setenv("PYLENS_MAX_BODY_BYTES", "2048")
    hardened_app = create_app()
    hardened_client = TestClient(hardened_app, raise_server_exceptions=False)

    # Explicit CORS origin allowed; unknown origin omitted
    allowed = hardened_client.get(
        "/health",
        headers={"Origin": "https://app.pylens.example"},
    )
    assert allowed.status_code == 200
    assert allowed.headers.get("access-control-allow-origin") == "https://app.pylens.example"

    disallowed = hardened_client.get(
        "/health",
        headers={"Origin": "https://evil.example"},
    )
    assert disallowed.status_code == 200
    assert "access-control-allow-origin" not in disallowed.headers

    # Oversized payload rejected with 413 without hitting handler
    oversized = hardened_client.post(
        "/api/diagrams/generate",
        json={"prompt": "x" * 3000},
    )
    assert oversized.status_code == 413

    # Unhandled internal error does not leak tracebacks or secrets
    @hardened_app.get("/_test-boom")
    def _boom() -> None:
        raise RuntimeError("secret-token-leak-check")

    boom_res = hardened_client.get("/_test-boom")
    assert boom_res.status_code == 500
    assert boom_res.json() == {"detail": "Internal server error."}
    assert "secret-token-leak-check" not in boom_res.text
    assert "Traceback" not in boom_res.text
