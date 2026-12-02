"""Phase 3 tests for geometry, customBounds, accessibility, WCAG, SVG safety, and auto-fix."""

from __future__ import annotations

from app.diagrams.layouts import build_sample_document
from app.diagrams.renderer import RenderedDiagram, render_diagram
from app.diagrams.tokens import DEFAULT_PROFILES
from app.diagrams.validator import (
    render_and_validate_with_auto_fix,
    sanitize_svg_safety,
    validate_diagram,
    validate_raw_geometry,
)
from app.models.diagram import (
    CustomGeometryItem,
    DiagramDocument,
    DiagramNode,
    DiagramSeries,
    DiagramSeriesValue,
    DiagramTypeId,
    Point2D,
    PositionedEdge,
    PositionedLabelMask,
    PositionedRect,
)

CUSTOM_SVG_TYPES: list[DiagramTypeId] = [
    "bar",
    "line",
    "radar",
    "polar",
    "heatmap",
    "treemap",
    "packet-structure",
]


def test_passes_validation_cleanly_for_default_rendered_diagrams() -> None:
    doc = build_sample_document("architecture")
    res = render_and_validate_with_auto_fix(doc, DEFAULT_PROFILES[0])
    assert res.report.valid is True
    assert res.report.error_count == 0
    assert res.report.score >= 80


def test_detects_overlapping_nodes_and_out_of_bounds() -> None:
    findings = validate_raw_geometry(
        [
            PositionedRect(
                id="a", label="Service A", kind="service", x=10, y=10, width=140, height=60
            ),
            PositionedRect(
                id="b", label="Service B", kind="service", x=80, y=30, width=140, height=60
            ),
            PositionedRect(
                id="c", label="Outside", kind="service", x=950, y=10, width=140, height=60
            ),
        ],
        [],
        1000,
        600,
    )
    assert any(f.category == "overlap" for f in findings)
    assert any(f.category == "out-of-bounds" for f in findings)


def test_detects_diagonal_crowded_intersection_and_clipped_labels() -> None:
    findings = validate_raw_geometry(
        [PositionedRect(id="n1", label="Gateway", kind="api", x=200, y=100, width=140, height=60)],
        [
            PositionedEdge(
                id="e1",
                from_node="a",
                to="b",
                points=[Point2D(x=100, y=100), Point2D(x=250, y=200)],
                path_d="M 100 100 L 250 200",
                role="default",
                style="solid",
                label_mask=PositionedLabelMask(
                    id="m1",
                    text="Calls",
                    x=210,
                    y=110,
                    width=50,
                    height=14,
                    edge_id="e1",
                ),
            ),
            PositionedEdge(
                id="e2",
                from_node="c",
                to="d",
                points=[Point2D(x=102, y=102), Point2D(x=102, y=220)],
                path_d="M 102 102 L 102 220",
                role="default",
                style="solid",
            ),
            PositionedEdge(
                id="e3",
                from_node="e",
                to="f",
                points=[Point2D(x=50, y=150), Point2D(x=200, y=150)],
                path_d="M 50 150 L 200 150",
                role="default",
                style="solid",
            ),
        ],
        1000,
        600,
    )
    assert any(f.category == "connector-attachment" for f in findings)
    assert any(f.category == "crowded-connection" for f in findings)
    assert any(f.category == "arrow-intersection" for f in findings)
    assert any(f.category == "clipped-label" for f in findings)


def test_strips_unsafe_svg_constructs() -> None:
    dirty = (
        '<svg role="img" aria-label="x"><title>x</title>'
        "<script>alert(1)</script>"
        '<rect onclick="evil()" x="0" y="0" width="10" height="10"/>'
        '<a href="javascript:alert(2)">x</a>'
        "<foreignObject><div>bad</div></foreignObject></svg>"
    )
    res = sanitize_svg_safety(dirty)
    assert res.safe is False
    assert len(res.findings) == 4
    assert "<script" not in res.sanitized
    assert "onclick=" not in res.sanitized
    assert "javascript:" not in res.sanitized
    assert "<foreignObject" not in res.sanitized


def test_flags_missing_accessibility_and_low_contrast() -> None:
    doc = build_sample_document("flowchart")
    rendered = render_diagram(doc, DEFAULT_PROFILES[0])
    broken = RenderedDiagram(
        svg="<svg><rect width='10' height='10'/></svg>",
        html=rendered.html,
        layout=rendered.layout,
        block_registry=rendered.block_registry,
        tokens=rendered.tokens.model_copy(update={"ink": "#20222a"}),
        typography=rendered.typography,
    )
    report = validate_diagram(broken, doc, DEFAULT_PROFILES[0])
    assert any(f.id == "a11y-svg-meta" for f in report.findings)
    assert any(f.id == "a11y-contrast-ink" for f in report.findings)


def test_custom_bounds_validation_for_all_7_custom_svg_types() -> None:
    for type_id in CUSTOM_SVG_TYPES:
        doc = build_sample_document(type_id)
        res = render_and_validate_with_auto_fix(doc, DEFAULT_PROFILES[0])
        assert len(res.rendered.layout.custom_bounds or []) > 0, f"{type_id} missing customBounds"
        assert res.report.valid is True, f"{type_id} failed validation"
        assert res.report.warning_count == 0, f"{type_id} had warnings"


def test_detects_custom_oob_overlaps_and_container_overflow() -> None:
    findings = validate_raw_geometry(
        [],
        [],
        800,
        500,
        [
            CustomGeometryItem(
                id="l1", kind="label", text="January", x=100, y=400, width=60, height=12
            ),
            CustomGeometryItem(
                id="l2", kind="label", text="February", x=120, y=400, width=60, height=12
            ),
            CustomGeometryItem(id="oob", kind="shape", x=780, y=100, width=50, height=40),
            CustomGeometryItem(id="box1", kind="shape", x=64, y=64, width=32, height=54),
            CustomGeometryItem(
                id="lbl1",
                kind="label",
                text="Very Long Field Name",
                x=50,
                y=78,
                width=110,
                height=12,
                container_id="box1",
            ),
        ],
    )
    assert any(f.category == "overlap" and "custom-overlap" in f.id for f in findings)
    assert any(f.category == "out-of-bounds" and "custom-oob" in f.id for f in findings)
    assert any(f.category == "text-overflow" and "custom-overflow" in f.id for f in findings)


def test_does_not_flag_overlapping_decorative_shapes() -> None:
    findings = validate_raw_geometry(
        [],
        [],
        800,
        500,
        [
            CustomGeometryItem(id="s1", kind="shape", x=50, y=50, width=100, height=100),
            CustomGeometryItem(id="s2", kind="shape", x=80, y=80, width=100, height=100),
            CustomGeometryItem(id="l1", kind="label", text="Q1", x=50, y=200, width=30, height=12),
            CustomGeometryItem(id="l2", kind="label", text="Q2", x=120, y=200, width=30, height=12),
        ],
    )
    assert not any(f.category == "overlap" for f in findings)


def test_detects_dense_compact_bar_chart_overlaps_and_autofix_long_labels() -> None:
    bar_doc = build_sample_document("bar").model_copy(
        update={
            "series": [
                DiagramSeries(
                    name="Dense",
                    focal=True,
                    values=[
                        DiagramSeriesValue(label=f"Category-{i + 1}", value=(i + 1) * 5)
                        for i in range(18)
                    ],
                )
            ]
        }
    )
    compact = DEFAULT_PROFILES[0].model_copy(update={"size_preset": "compact"})
    rendered = render_diagram(bar_doc, compact)
    report = validate_diagram(rendered, bar_doc, compact)
    assert any(f.category == "overlap" for f in report.findings)

    overflow_doc = DiagramDocument(
        type="architecture",
        title="Overflow Check",
        nodes=[
            DiagramNode(
                id="long1",
                label="Extremely Long Microservice Gateway Name Exceeding Width",
                kind="service",
            )
        ],
    )
    fixed = render_and_validate_with_auto_fix(overflow_doc, DEFAULT_PROFILES[0])
    assert any("Shortened overflowing label" in msg for msg in fixed.applied_fixes)
