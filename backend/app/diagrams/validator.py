"""Geometry, customBounds, accessibility, WCAG contrast, SVG safety, and auto-fix validator."""

from __future__ import annotations

import math
import re
from dataclasses import dataclass

from app.diagrams.primitives import estimate_text_width, fmt_num, truncate_text
from app.diagrams.renderer import RenderedDiagram, render_diagram
from app.diagrams.tokens import DEFAULT_PROFILES, GEOMETRY_RULES, contrast_ratio
from app.models.diagram import (
    BlockRegistry,
    CustomGeometryItem,
    DiagramDocument,
    LayoutResult,
    Point2D,
    PositionedEdge,
    PositionedRect,
)
from app.models.profile import DesignProfile, DesignTokens, TypographyTokens
from app.models.validation import ValidationFinding, ValidationReport


@dataclass
class SvgSafetyResult:
    safe: bool
    findings: list[ValidationFinding]
    sanitized: str


@dataclass
class AutoFixResult:
    rendered: RenderedDiagram
    report: ValidationReport
    applied_fixes: list[str]


_DANGEROUS_SVG_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"<script[\s>][\s\S]*?</script>", re.IGNORECASE), "<script> tag"),
    (
        re.compile(r"\son[a-z]+\s*=\s*[\"'][^\"']*[\"']", re.IGNORECASE),
        "inline on* event handler",
    ),
    (re.compile(r"javascript\s*:", re.IGNORECASE), "javascript: URI"),
    (
        re.compile(r"<foreignObject[\s>][\s\S]*?</foreignObject>", re.IGNORECASE),
        "<foreignObject> element",
    ),
]


def _rects_overlap(
    ax: float,
    ay: float,
    aw: float,
    ah: float,
    bx: float,
    by: float,
    bw: float,
    bh: float,
    margin: float = 0,
) -> bool:
    return (
        ax < bx + bw + margin
        and ax + aw + margin > bx
        and ay < by + bh + margin
        and ay + ah + margin > by
    )


def _rect_contains(outer: PositionedRect, inner: PositionedRect) -> bool:
    return (
        inner.x >= outer.x
        and inner.y >= outer.y
        and inner.x + inner.width <= outer.x + outer.width
        and inner.y + inner.height <= outer.y + outer.height
    )


def _segments_intersect(p1: Point2D, p2: Point2D, p3: Point2D, p4: Point2D) -> bool:
    h1 = abs(p1.y - p2.y) < 0.5
    v1 = abs(p1.x - p2.x) < 0.5
    h2 = abs(p3.y - p4.y) < 0.5
    v2 = abs(p3.x - p4.x) < 0.5

    if h1 and v2:
        x_min = min(p1.x, p2.x) + 2
        x_max = max(p1.x, p2.x) - 2
        y_min = min(p3.y, p4.y) + 2
        y_max = max(p3.y, p4.y) - 2
        return x_min < p3.x < x_max and y_min < p1.y < y_max
    if v1 and h2:
        x_min = min(p3.x, p4.x) + 2
        x_max = max(p3.x, p4.x) - 2
        y_min = min(p1.y, p2.y) + 2
        y_max = max(p1.y, p2.y) - 2
        return x_min < p1.x < x_max and y_min < p3.y < y_max
    return False


def sanitize_svg_safety(svg: str) -> SvgSafetyResult:
    findings: list[ValidationFinding] = []
    sanitized = svg

    for pattern, name in _DANGEROUS_SVG_PATTERNS:
        if pattern.search(sanitized):
            slug = re.sub(r"\W+", "-", name)
            findings.append(
                ValidationFinding(
                    id=f"safety-{slug}",
                    category="svg-safety",
                    severity="error",
                    message=f"Unsafe SVG construct detected: {name}.",
                    suggestion=f"Strip {name} before rendering or exporting.",
                    auto_fixable=True,
                )
            )
            sanitized = pattern.sub("", sanitized)

    return SvgSafetyResult(safe=len(findings) == 0, findings=findings, sanitized=sanitized)


def validate_diagram(
    rendered: RenderedDiagram,
    doc: DiagramDocument,
    profile: DesignProfile | None = None,
) -> ValidationReport:
    del doc, profile  # Kept for API parity with TypeScript validateDiagram(rendered, doc, profile)
    findings: list[ValidationFinding] = []
    layout = rendered.layout
    svg = rendered.svg
    tokens = rendered.tokens
    nodes = layout.nodes
    edges = layout.edges

    # 1. Overlapping nodes
    for i in range(len(nodes)):
        for j in range(i + 1, len(nodes)):
            a = nodes[i]
            b = nodes[j]
            if _rect_contains(a, b) or _rect_contains(b, a):
                continue
            if _rects_overlap(a.x, a.y, a.width, a.height, b.x, b.y, b.width, b.height, 0):
                findings.append(
                    ValidationFinding(
                        id=f"overlap-{a.id}-{b.id}",
                        category="overlap",
                        severity="error",
                        message=f'Nodes "{a.label}" and "{b.label}" overlap.',
                        suggestion=(
                            f'Increase spacing between "{a.id}" and "{b.id}" '
                            f"by at least {GEOMETRY_RULES['minNodeGap']}px."
                        ),
                        element_ids=[a.id, b.id],
                        auto_fixable=True,
                    )
                )

    # 2. Out-of-bounds & Text overflow
    for n in nodes:
        if n.x < 0 or n.y < 0 or n.x + n.width > layout.width or n.y + n.height > layout.height:
            findings.append(
                ValidationFinding(
                    id=f"oob-{n.id}",
                    category="out-of-bounds",
                    severity="error",
                    message=(
                        f'Node "{n.label}" extends outside canvas '
                        f"({fmt_num(layout.width)}x{fmt_num(layout.height)})."
                    ),
                    suggestion="Expand canvas viewBox or reposition node inside margins.",
                    element_ids=[n.id],
                    auto_fixable=True,
                )
            )
        text_w = estimate_text_width(n.label, 12, False)
        if text_w > n.width - 24:
            findings.append(
                ValidationFinding(
                    id=f"overflow-{n.id}",
                    category="text-overflow",
                    severity="warning",
                    message=(
                        f'Label "{n.label}" ({text_w}px) may overflow '
                        f"node width ({fmt_num(n.width)}px)."
                    ),
                    suggestion="Widen node box or shorten label.",
                    element_ids=[n.id],
                    auto_fixable=True,
                )
            )

    # 2b. Custom SVG structured geometry (charts, matrices, treemaps, bitfields)
    custom_bounds = layout.custom_bounds or []
    custom_shape_map = {item.id: item for item in custom_bounds if item.kind == "shape"}
    custom_labels = [item for item in custom_bounds if item.kind == "label"]

    for item in custom_bounds:
        if (
            item.x < 0
            or item.y < 0
            or item.x + item.width > layout.width
            or item.y + item.height > layout.height
        ):
            findings.append(
                ValidationFinding(
                    id=f"custom-oob-{item.id}",
                    category="out-of-bounds",
                    severity="error",
                    message=(
                        f'Custom element "{item.text or item.id}" extends outside canvas '
                        f"({fmt_num(layout.width)}x{fmt_num(layout.height)})."
                    ),
                    suggestion="Expand canvas viewBox or tighten chart margins.",
                    element_ids=[item.id],
                    auto_fixable=False,
                )
            )
        if item.kind == "label" and item.container_id:
            container = custom_shape_map.get(item.container_id)
            if container is not None and item.width > container.width - 4:
                findings.append(
                    ValidationFinding(
                        id=f"custom-overflow-{item.id}",
                        category="text-overflow",
                        severity="warning",
                        message=(
                            f'Label "{item.text or item.id}" ({fmt_num(item.width)}px) '
                            f"exceeds container width ({fmt_num(container.width)}px)."
                        ),
                        suggestion="Shorten label or widen container.",
                        element_ids=[item.id, container.id],
                        auto_fixable=False,
                    )
                )

    for i in range(len(custom_labels)):
        for j in range(i + 1, len(custom_labels)):
            a = custom_labels[i]
            b = custom_labels[j]
            if _rects_overlap(a.x, a.y, a.width, a.height, b.x, b.y, b.width, b.height, 0):
                findings.append(
                    ValidationFinding(
                        id=f"custom-overlap-{a.id}-{b.id}",
                        category="overlap",
                        severity="warning",
                        message=(
                            f'Custom labels "{a.text or a.id}" and "{b.text or b.id}" overlap.'
                        ),
                        suggestion=(
                            "Reduce label density, shorten labels, or use a wider size preset."
                        ),
                        element_ids=[a.id, b.id],
                        auto_fixable=False,
                    )
                )

    # 3. Connector attachments, clipped labels, intersections, crowded connections
    endpoints: list[tuple[str, float, float]] = []
    for e in edges:
        for k in range(len(e.points) - 1):
            p1 = e.points[k]
            p2 = e.points[k + 1]
            dx = abs(p1.x - p2.x)
            dy = abs(p1.y - p2.y)
            if dx > 1 and dy > 1:
                findings.append(
                    ValidationFinding(
                        id=f"diag-{e.id}-{k}",
                        category="connector-attachment",
                        severity="error",
                        message=(
                            f'Connector "{e.id}" has a diagonal segment '
                            f"({fmt_num(p1.x)},{fmt_num(p1.y)}) -> "
                            f"({fmt_num(p2.x)},{fmt_num(p2.y)})."
                        ),
                        suggestion="Route all connectors orthogonally with rounded corners.",
                        element_ids=[e.id],
                        auto_fixable=True,
                    )
                )

        if len(e.points) >= 2:
            endpoints.append((e.id, e.points[0].x, e.points[0].y))
            endpoints.append((e.id, e.points[-1].x, e.points[-1].y))

        if e.label_mask:
            lm = e.label_mask
            for n in nodes:
                if _rects_overlap(lm.x, lm.y, lm.width, lm.height, n.x, n.y, n.width, n.height, 0):
                    findings.append(
                        ValidationFinding(
                            id=f"clipped-label-{e.id}-{n.id}",
                            category="clipped-label",
                            severity="warning",
                            message=(
                                f'Label "{lm.text}" overlaps node "{n.label}" and may be clipped.'
                            ),
                            suggestion="Offset label mask along an open connector segment.",
                            element_ids=[e.id, n.id],
                            auto_fixable=True,
                        )
                    )

    for i in range(len(endpoints)):
        for j in range(i + 1, len(endpoints)):
            e1_id, x1, y1 = endpoints[i]
            e2_id, x2, y2 = endpoints[j]
            if e1_id == e2_id:
                continue
            dist = math.hypot(x1 - x2, y1 - y2)
            if dist < 10:
                findings.append(
                    ValidationFinding(
                        id=f"crowded-{e1_id}-{e2_id}",
                        category="crowded-connection",
                        severity="warning",
                        message=(f'Connectors "{e1_id}" and "{e2_id}" attach within {dist:.1f}px.'),
                        suggestion=(
                            f"Fan attach points at least "
                            f"{GEOMETRY_RULES['minAttachPointSpacing']}px apart."
                        ),
                        element_ids=[e1_id, e2_id],
                        auto_fixable=True,
                    )
                )

    for i in range(len(edges)):
        for j in range(i + 1, len(edges)):
            e1 = edges[i]
            e2 = edges[j]
            intersects = False
            for a in range(len(e1.points) - 1):
                if intersects:
                    break
                for b in range(len(e2.points) - 1):
                    if _segments_intersect(
                        e1.points[a],
                        e1.points[a + 1],
                        e2.points[b],
                        e2.points[b + 1],
                    ):
                        intersects = True
                        break
            if intersects:
                findings.append(
                    ValidationFinding(
                        id=f"intersect-{e1.id}-{e2.id}",
                        category="arrow-intersection",
                        severity="info",
                        message=f'Connectors "{e1.id}" and "{e2.id}" cross each other.',
                        suggestion=(
                            "Reorder nodes or apply a bridge/lane offset to reduce crossings."
                        ),
                        element_ids=[e1.id, e2.id],
                        auto_fixable=False,
                    )
                )

    # 4. Accessibility & WCAG Contrast
    if "<title>" not in svg or 'role="img"' not in svg or "aria-label=" not in svg:
        findings.append(
            ValidationFinding(
                id="a11y-svg-meta",
                category="accessibility",
                severity="error",
                message='SVG is missing <title>, role="img", or aria-label.',
                suggestion="Include accessible SVG metadata on the root <svg> element.",
                auto_fixable=True,
            )
        )

    ink_contrast = contrast_ratio(tokens.ink, tokens.paper)
    if ink_contrast < 4.5:
        findings.append(
            ValidationFinding(
                id="a11y-contrast-ink",
                category="accessibility",
                severity="error",
                message=(f"Primary ink contrast ({ink_contrast:.2f}:1) is below WCAG AA 4.5:1."),
                suggestion="Select a higher-contrast theme or adjust ink/paper tokens.",
                auto_fixable=False,
            )
        )

    # 5. SVG Safety
    safety = sanitize_svg_safety(svg)
    findings.extend(safety.findings)

    error_count = sum(1 for f in findings if f.severity == "error")
    warning_count = sum(1 for f in findings if f.severity == "warning")
    score = max(0, 100 - error_count * 20 - warning_count * 8)

    return ValidationReport(
        valid=error_count == 0,
        score=score,
        error_count=error_count,
        warning_count=warning_count,
        findings=findings,
    )


def render_and_validate_with_auto_fix(
    doc: DiagramDocument,
    profile: DesignProfile | None = None,
    max_passes: int = 3,
) -> AutoFixResult:
    """Automated render -> validate -> fix cycle (up to 3 passes)."""
    prof = profile if profile is not None else DEFAULT_PROFILES[0]
    working_doc = doc.model_copy(deep=True)
    applied_fixes: list[str] = []

    rendered = render_diagram(working_doc, prof)
    report = validate_diagram(rendered, working_doc, prof)

    for _ in range(max_passes):
        if report.valid and report.warning_count == 0:
            break
        changed = False

        for f in report.findings:
            if f.category == "text-overflow" and f.element_ids:
                target_id = f.element_ids[0]
                node = next((n for n in working_doc.nodes if n.id == target_id), None)
                if node is not None and len(node.label) > 28:
                    node.label = truncate_text(node.label, 26)
                    applied_fixes.append(f'Shortened overflowing label on "{node.id}".')
                    changed = True

            if f.category == "overlap" and f.element_ids:
                for elem_id in f.element_ids:
                    node = next((n for n in working_doc.nodes if n.id == elem_id), None)
                    if node is not None and (node.x is not None or node.y is not None):
                        node.x = None
                        node.y = None
                        applied_fixes.append(
                            f'Cleared overlapping manual coordinates on "{elem_id}".'
                        )
                        changed = True

            if f.category == "svg-safety":
                clean = sanitize_svg_safety(rendered.svg)
                rendered = RenderedDiagram(
                    svg=clean.sanitized,
                    html=rendered.html,
                    layout=rendered.layout,
                    block_registry=rendered.block_registry,
                    tokens=rendered.tokens,
                    typography=rendered.typography,
                )
                applied_fixes.append("Stripped unsafe SVG constructs.")
                changed = True

        if not changed:
            break
        rendered = render_diagram(working_doc, prof)
        report = validate_diagram(rendered, working_doc, prof)

    clean = sanitize_svg_safety(rendered.svg)
    if not clean.safe:
        rendered = RenderedDiagram(
            svg=clean.sanitized,
            html=rendered.html,
            layout=rendered.layout,
            block_registry=rendered.block_registry,
            tokens=rendered.tokens,
            typography=rendered.typography,
        )
        applied_fixes.append("Sanitized unsafe SVG output.")
        report = validate_diagram(rendered, working_doc, prof)

    return AutoFixResult(rendered=rendered, report=report, applied_fixes=applied_fixes)


def validate_raw_geometry(
    nodes: list[PositionedRect],
    edges: list[PositionedEdge],
    width: float,
    height: float,
    custom_bounds: list[CustomGeometryItem] | None = None,
) -> list[ValidationFinding]:
    """Validates raw positioned geometry directly."""
    block_registry = BlockRegistry(
        version="1.0",
        diagram_id="check",
        type="architecture",
        title="check",
        width=width,
        height=height,
        blocks=[],
        connections=[],
    )
    mock_rendered = RenderedDiagram(
        svg='<svg role="img" aria-label="check"><title>check</title></svg>',
        html="",
        layout=LayoutResult(
            width=width,
            height=height,
            nodes=nodes,
            zones=[],
            edges=edges,
            custom_svg="",
            custom_bounds=custom_bounds if custom_bounds is not None else [],
            block_registry=block_registry,
        ),
        block_registry=block_registry,
        tokens=DesignTokens(
            paper="#f5f5f5",
            paper2="#ececec",
            ink="#2d3142",
            ink_strong="#111111",
            muted="#4f5d75",
            soft="#5a6580",
            rule="rgba(45,49,66,0.12)",
            rule_solid="#bfc0c0",
            accent="#bf4520",
            accent_tint="rgba(191,69,32,0.08)",
            link="#2e5aa8",
            series=("#7c8f6f", "#5e7a9b", "#b8915a", "#9c6b50", "#6e6479"),
        ),
        typography=TypographyTokens(
            title_font="sans-serif",
            body_font="sans-serif",
            mono_font="monospace",
        ),
    )
    return validate_diagram(
        mock_rendered,
        DiagramDocument(type="architecture", title="check"),
    ).findings
