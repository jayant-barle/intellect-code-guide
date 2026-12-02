"""Phase 5 FastAPI endpoint tests."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.api.main import create_app
from app.diagrams.layouts import build_sample_document

client = TestClient(create_app())


def test_health_types_and_profiles_endpoints() -> None:
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["ok"] is True

    all_types = client.get("/api/diagrams/types")
    assert all_types.status_code == 200
    assert all_types.json()["total"] == 54

    searched = client.get("/api/diagrams/types", params={"q": "bitfield"})
    assert searched.status_code == 200
    assert any(t["id"] == "packet-structure" for t in searched.json()["types"])

    profiles = client.get("/api/diagrams/profiles")
    assert profiles.status_code == 200
    assert len(profiles.json()["profiles"]) == 5


def test_generate_layout_render_validate_import_and_export_endpoints() -> None:
    gen = client.post(
        "/api/diagrams/generate",
        json={"prompt": "Architecture of web client, API gateway, Redis cache, Postgres DB"},
    )
    assert gen.status_code == 200
    gen_data = gen.json()
    assert gen_data["document"]["type"] == "architecture"
    assert gen_data["svg"].startswith("<svg ")
    assert gen_data["report"]["valid"] is True

    doc_payload = build_sample_document("architecture").model_dump(by_alias=True, exclude_none=True)

    layout_res = client.post("/api/diagrams/layout", json={"document": doc_payload})
    assert layout_res.status_code == 200
    assert layout_res.json()["width"] == 1040

    render_res = client.post("/api/diagrams/render", json={"document": doc_payload})
    assert render_res.status_code == 200
    assert "blockRegistry" in render_res.json()

    val_res = client.post("/api/diagrams/validate", json={"document": doc_payload})
    assert val_res.status_code == 200
    assert val_res.json()["valid"] is True

    imp_ok = client.post(
        "/api/diagrams/import",
        json={"format": "mermaid", "source": "flowchart TD\nA[Client] --> B[API]"},
    )
    assert imp_ok.status_code == 200
    assert imp_ok.json()["ok"] is True
    assert len(imp_ok.json()["document"]["nodes"]) == 2

    imp_bad = client.post(
        "/api/diagrams/import",
        json={"format": "drawio", "source": "<not-drawio/>"},
    )
    assert imp_bad.status_code == 200
    assert imp_bad.json()["ok"] is False

    exp_pdf = client.post(
        "/api/diagrams/export",
        json={"document": doc_payload, "format": "pdf"},
    )
    assert exp_pdf.status_code == 200
    assert exp_pdf.json()["isBinary"] is True
    assert exp_pdf.json()["mimeType"] == "application/pdf"
