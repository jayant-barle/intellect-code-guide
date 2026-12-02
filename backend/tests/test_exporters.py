"""Phase 4 tests for HTML, SVG, Block Registry JSON, PDF, and PNG fallback exporters."""

from __future__ import annotations

import json

from app.diagrams.exporters import export_diagram
from app.diagrams.layouts import build_sample_document
from app.diagrams.tokens import DEFAULT_PROFILES


def test_exports_html_svg_json_pdf_and_png_fallback() -> None:
    doc = build_sample_document("architecture")

    html_exp = export_diagram(doc, DEFAULT_PROFILES[0], "html")
    assert isinstance(html_exp.content, str) and "<!DOCTYPE html>" in html_exp.content

    svg_exp = export_diagram(doc, DEFAULT_PROFILES[0], "svg")
    assert isinstance(svg_exp.content, str) and svg_exp.content.startswith("<?xml")

    json_exp = export_diagram(doc, DEFAULT_PROFILES[0], "json")
    parsed = json.loads(str(json_exp.content))
    assert parsed["version"] == "1.0"
    assert parsed["type"] == "architecture"

    pdf_exp = export_diagram(doc, DEFAULT_PROFILES[0], "pdf")
    assert isinstance(pdf_exp.content, bytes)
    assert pdf_exp.content[:8] == b"%PDF-1.4"
    assert b"%%EOF" in pdf_exp.content

    png_exp = export_diagram(doc, DEFAULT_PROFILES[0], "png")
    assert isinstance(png_exp.content, bytes)
    assert png_exp.content.startswith(b"<svg ")


def test_exports_packet_structure_pdf_fields() -> None:
    doc = build_sample_document("packet-structure")
    pdf_exp = export_diagram(doc, DEFAULT_PROFILES[0], "pdf")
    assert isinstance(pdf_exp.content, bytes)
    assert b"Total Length\\(16b\\)" in pdf_exp.content
