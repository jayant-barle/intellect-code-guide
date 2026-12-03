"""Phase 4 tests for HTML, SVG, Block Registry JSON, PDF, and genuine PNG exporters."""

from __future__ import annotations

import json
import struct
import zlib

import pytest

from app.diagrams.exporters import export_diagram, render_svg_to_png_bytes
from app.diagrams.layouts import build_sample_document
from app.diagrams.tokens import DEFAULT_PROFILES

_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def _png_dimensions(png_bytes: bytes) -> tuple[int, int]:
    assert png_bytes.startswith(_PNG_SIGNATURE)
    assert png_bytes[12:16] == b"IHDR"
    return struct.unpack(">II", png_bytes[16:24])


def _first_idat_pixel_rgba(png_bytes: bytes) -> tuple[int, int, int, int]:
    pos = 8
    idat_chunks: list[bytes] = []
    while pos < len(png_bytes):
        length = struct.unpack(">I", png_bytes[pos : pos + 4])[0]
        chunk_type = png_bytes[pos + 4 : pos + 8]
        data = png_bytes[pos + 8 : pos + 8 + length]
        if chunk_type == b"IDAT":
            idat_chunks.append(data)
        pos += 12 + length
    raw = zlib.decompress(b"".join(idat_chunks))
    # First byte is scanline filter (0), next 4 bytes are RGBA of pixel (0, 0).
    return tuple(raw[1:5])  # type: ignore[return-value]


def test_exports_html_svg_json_pdf_and_genuine_png() -> None:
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
    assert png_exp.mime_type == "image/png"
    assert _png_dimensions(png_exp.content) == (1040, 640)
    assert len(png_exp.content) > 1000


def test_png_rasterizer_dimensions_backgrounds_sanitization_and_errors() -> None:
    sample_svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20" viewBox="0 0 40 20">'
        "<script>alert(1)</script>"
        '<rect x="10" y="5" width="20" height="10" fill="#ff0000" onclick="evil()"/>'
        "</svg>"
    )

    transparent_png = render_svg_to_png_bytes(sample_svg)
    assert _png_dimensions(transparent_png) == (40, 20)
    assert _first_idat_pixel_rgba(transparent_png) == (0, 0, 0, 0)

    white_bg_png = render_svg_to_png_bytes(sample_svg, background="#ffffff", scale=2.0)
    assert _png_dimensions(white_bg_png) == (80, 40)
    assert _first_idat_pixel_rgba(white_bg_png) == (255, 255, 255, 255)

    explicit_size_png = render_svg_to_png_bytes(sample_svg, width=120, height=60)
    assert _png_dimensions(explicit_size_png) == (120, 60)

    for bad_svg in ("", "   ", "<div>not svg</div>", "<svg><unclosed"):
        with pytest.raises(ValueError):
            render_svg_to_png_bytes(bad_svg)

    with pytest.raises(ValueError):
        render_svg_to_png_bytes(sample_svg, scale=0)

    with pytest.raises(ValueError):
        render_svg_to_png_bytes(sample_svg, width=-10)


def test_exports_packet_structure_pdf_fields() -> None:
    doc = build_sample_document("packet-structure")
    pdf_exp = export_diagram(doc, DEFAULT_PROFILES[0], "pdf")
    assert isinstance(pdf_exp.content, bytes)
    assert b"Total Length\\(16b\\)" in pdf_exp.content
