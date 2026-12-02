"""Phase 2 tests for primitives, 54-type layouts, animation, and renderer."""

from __future__ import annotations

from app.diagrams.layouts import build_sample_document
from app.diagrams.primitives import (
    compute_orthogonal_path,
    escape_xml,
    fan_attach_point,
    render_semantic_icon,
)
from app.diagrams.renderer import render_diagram
from app.diagrams.tokens import DEFAULT_PROFILES
from app.models.diagram import DIAGRAM_TYPE_IDS, AnimationConfig, Point2D, PositionedRect


def test_renders_valid_svg_html_and_block_registry_for_all_54_types() -> None:
    for type_id in DIAGRAM_TYPE_IDS:
        doc = build_sample_document(type_id)
        rendered = render_diagram(doc, DEFAULT_PROFILES[0])
        assert rendered.svg.startswith("<svg "), f"{type_id} missing <svg>"
        assert "</svg>" in rendered.svg, f"{type_id} missing </svg>"
        assert "<!DOCTYPE html>" in rendered.html, f"{type_id} missing HTML doctype"
        assert rendered.block_registry.type == type_id
        assert rendered.layout.width > 0 and rendered.layout.height > 0


def test_fans_multiple_attach_points_with_12px_spacing() -> None:
    rect = PositionedRect(
        id="n1",
        label="Node",
        kind="service",
        x=100,
        y=100,
        width=160,
        height=64,
    )
    p0 = fan_attach_point(rect, "bottom", 0, 3)
    p1 = fan_attach_point(rect, "bottom", 1, 3)
    p2 = fan_attach_point(rect, "bottom", 2, 3)
    assert p1.x - p0.x >= 12
    assert p2.x - p1.x >= 12
    assert p0.y == 164


def test_produces_rounded_orthogonal_paths_using_q_bends() -> None:
    d = compute_orthogonal_path(
        [
            Point2D(x=0, y=0),
            Point2D(x=50, y=0),
            Point2D(x=50, y=50),
            Point2D(x=100, y=50),
        ]
    )
    assert "Q 50 0" in d
    assert "Q 50 50" in d


def test_supports_static_first_animation_and_reduced_motion() -> None:
    base = build_sample_document("architecture")
    step_doc = base.model_copy(
        update={
            "animation": AnimationConfig(mode="step", step_duration_ms=480, hold_duration_ms=720)
        }
    )
    rendered = render_diagram(step_doc, DEFAULT_PROFILES[2])
    assert 'data-motion-mode="step"' in rendered.html
    assert "prefers-reduced-motion: reduce" in rendered.html
    assert 'data-action="replay"' in rendered.html


def test_escapes_xml_and_renders_semantic_icons() -> None:
    assert escape_xml("<a & \"b\">'c'") == "&lt;a &amp; &quot;b&quot;&gt;&#39;c&#39;"
    icon = render_semantic_icon("database", 10, 12, "#4ade80")
    assert "translate(10,12)" in icon
    assert "<ellipse" in icon
