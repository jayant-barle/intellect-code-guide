"""SVG primitives, orthogonal connector router, and semantic icons from primitives.ts."""

from __future__ import annotations

import math
from typing import Literal

from app.diagrams.tokens import GEOMETRY_RULES
from app.models.diagram import (
    EdgeRole,
    EdgeStyle,
    NodeKind,
    Point2D,
    PositionedEdge,
    PositionedLabelMask,
    PositionedRect,
    PositionedZone,
)
from app.models.profile import DesignTokens, TypographyTokens

EdgeSide = Literal["top", "right", "bottom", "left"]


def _js_round(value: float) -> int:
    return math.floor(value + 0.5)


def _round1(value: float) -> float:
    return _js_round(value * 10) / 10.0


def fmt_num(value: float | int) -> str:
    """Formats numbers like JavaScript Number.toString() (no trailing .0 on integers)."""
    if isinstance(value, int):
        return str(value)
    if value.is_integer():
        return str(int(value))
    return str(value)


def escape_xml(value: str) -> str:
    return (
        value.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&#39;")
    )


def estimate_text_width(text: str, font_size: float = 12, is_mono: bool = False) -> int:
    factor = 0.62 if is_mono else 0.56
    return max(16, math.ceil(len(text) * font_size * factor))


def truncate_text(text: str, max_chars: int) -> str:
    if len(text) <= max_chars:
        return text
    if max_chars <= 3:
        return text[:max_chars]
    return f"{text[: max_chars - 1]}…"


def render_semantic_icon(kind: NodeKind, x: float, y: float, color: str) -> str:
    """Clean 16x16 inline SVG semantic icons (stroke-only, inherits current color)."""
    g_start = (
        f'<g transform="translate({fmt_num(x)},{fmt_num(y)})" fill="none" stroke="{color}" '
        'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    )
    if kind in ("database", "storage", "table"):
        return (
            f'{g_start}<ellipse cx="8" cy="3.5" rx="5.5" ry="2"/>'
            '<path d="M2.5 3.5v9c0 1.1 2.46 2 5.5 2s5.5-.9 5.5-2v-9"/>'
            '<path d="M2.5 8c0 1.1 2.46 2 5.5 2s5.5-.9 5.5-2"/></g>'
        )
    if kind in ("user", "actor"):
        return (
            f'{g_start}<circle cx="8" cy="5" r="2.8"/>'
            '<path d="M2.5 14c0-2.6 2.46-4.5 5.5-4.5s5.5 1.9 5.5 4.5"/></g>'
        )
    if kind == "server":
        return (
            f'{g_start}<rect x="2" y="2" width="12" height="5" rx="1"/>'
            '<rect x="2" y="9" width="12" height="5" rx="1"/>'
            f'<circle cx="4.5" cy="4.5" r="0.6" fill="{color}"/>'
            f'<circle cx="4.5" cy="11.5" r="0.6" fill="{color}"/></g>'
        )
    if kind == "api":
        return (
            f'{g_start}<polyline points="5 4 1.5 8 5 12"/>'
            '<polyline points="11 4 14.5 8 11 12"/>'
            '<line x1="9.5" y1="3" x2="6.5" y2="13"/></g>'
        )
    if kind == "external":
        return (
            f'{g_start}<circle cx="8" cy="8" r="5.8"/>'
            '<path d="M2.4 8h11.2"/>'
            '<path d="M8 2.2c1.8 1.9 2.5 3.8 2.5 5.8s-.7 3.9-2.5 5.8'
            'c-1.8-1.9-2.5-3.8-2.5-5.8s.7-3.9 2.5-5.8z"/></g>'
        )
    if kind == "queue":
        return (
            f'{g_start}<rect x="2" y="3.5" width="12" height="9" rx="1.5"/>'
            '<line x1="6" y1="3.5" x2="6" y2="12.5"/>'
            '<line x1="10" y1="3.5" x2="10" y2="12.5"/></g>'
        )
    if kind == "cache":
        return f'{g_start}<polygon points="9 1.5 3 9 8 9 7 14.5 13 7 8 7 9 1.5"/></g>'
    if kind == "decision":
        return f'{g_start}<polygon points="8 1.5 14.5 8 8 14.5 1.5 8"/></g>'
    if kind == "class":
        return (
            f'{g_start}<rect x="2" y="2" width="12" height="12" rx="1.5"/>'
            '<line x1="2" y1="6" x2="14" y2="6"/>'
            '<line x1="2" y1="10" x2="14" y2="10"/></g>'
        )
    return (
        f'{g_start}<rect x="2.5" y="2.5" width="11" height="11" rx="2"/>'
        '<circle cx="8" cy="8" r="2"/></g>'
    )


def fan_attach_point(
    rect: PositionedRect,
    side: EdgeSide,
    index: int,
    total: int,
) -> Point2D:
    """Spreads N attach points evenly along an edge with >=12px spacing and >=8px clearance."""
    safe_total = max(1, total)
    k = min(safe_total, max(1, index + 1))
    clearance = GEOMETRY_RULES["minCornerPortClearance"]

    if side in ("top", "bottom"):
        usable = max(8.0, rect.width - clearance * 2)
        x = rect.x + clearance + (usable * k) / (safe_total + 1)
        y = rect.y if side == "top" else rect.y + rect.height
        return Point2D(x=_round1(x), y=y)

    usable = max(8.0, rect.height - clearance * 2)
    y = rect.y + clearance + (usable * k) / (safe_total + 1)
    x = rect.x if side == "left" else rect.x + rect.width
    return Point2D(x=x, y=_round1(y))


def compute_orthogonal_path(
    points: list[Point2D],
    preferred_radius: float | None = None,
) -> str:
    """Converts an orthogonal polyline into an SVG path with rounded quarter-arc corners."""
    radius = GEOMETRY_RULES["cornerRadius"] if preferred_radius is None else preferred_radius
    if not points:
        return ""
    if len(points) == 1:
        return f"M {fmt_num(points[0].x)} {fmt_num(points[0].y)}"
    if len(points) == 2:
        return (
            f"M {fmt_num(points[0].x)} {fmt_num(points[0].y)} "
            f"L {fmt_num(points[1].x)} {fmt_num(points[1].y)}"
        )

    parts = [f"M {fmt_num(points[0].x)} {fmt_num(points[0].y)}"]
    for i in range(1, len(points) - 1):
        prev_pt = points[i - 1]
        curr_pt = points[i]
        next_pt = points[i + 1]

        dx1 = curr_pt.x - prev_pt.x
        dy1 = curr_pt.y - prev_pt.y
        dx2 = next_pt.x - curr_pt.x
        dy2 = next_pt.y - curr_pt.y

        len1 = math.hypot(dx1, dy1)
        len2 = math.hypot(dx2, dy2)

        if len1 < 2 or len2 < 2 or abs(dx1 * dy2 - dy1 * dx2) < 0.01:
            parts.append(f"L {fmt_num(curr_pt.x)} {fmt_num(curr_pt.y)}")
            continue

        r = min(radius, len1 / 2, len2 / 2)
        ux1 = dx1 / len1
        uy1 = dy1 / len1
        ux2 = dx2 / len2
        uy2 = dy2 / len2

        p1x = _round1(curr_pt.x - ux1 * r)
        p1y = _round1(curr_pt.y - uy1 * r)
        p2x = _round1(curr_pt.x + ux2 * r)
        p2y = _round1(curr_pt.y + uy2 * r)

        parts.append(f"L {fmt_num(p1x)} {fmt_num(p1y)}")
        parts.append(f"Q {fmt_num(curr_pt.x)} {fmt_num(curr_pt.y)} {fmt_num(p2x)} {fmt_num(p2y)}")

    last = points[-1]
    parts.append(f"L {fmt_num(last.x)} {fmt_num(last.y)}")
    return " ".join(parts)


def route_orthogonal_edge(
    edge_id: str,
    from_rect: PositionedRect,
    to_rect: PositionedRect,
    *,
    from_index: int = 0,
    from_total: int = 1,
    to_index: int = 0,
    to_total: int = 1,
    label: str | None = None,
    role: EdgeRole = "default",
    style: EdgeStyle = "solid",
    bidirectional: bool | None = None,
    step: int | None = None,
    lane_offset: float = 0,
) -> PositionedEdge:
    """Routes an orthogonal connector between two positioned rectangles."""
    f_cx = from_rect.x + from_rect.width / 2
    f_cy = from_rect.y + from_rect.height / 2
    t_cx = to_rect.x + to_rect.width / 2
    t_cy = to_rect.y + to_rect.height / 2

    dx = t_cx - f_cx
    dy = t_cy - f_cy

    if abs(dx) >= abs(dy):
        from_side: EdgeSide = "right" if dx >= 0 else "left"
        to_side: EdgeSide = "left" if dx >= 0 else "right"
    else:
        from_side = "bottom" if dy >= 0 else "top"
        to_side = "top" if dy >= 0 else "bottom"

    start = fan_attach_point(from_rect, from_side, from_index, from_total)
    end = fan_attach_point(to_rect, to_side, to_index, to_total)

    if from_side in ("right", "left"):
        if abs(start.y - end.y) < 1:
            points = [start, end]
        else:
            mid_x = _round1((start.x + end.x) / 2 + lane_offset)
            points = [
                start,
                Point2D(x=mid_x, y=start.y),
                Point2D(x=mid_x, y=end.y),
                end,
            ]
    else:
        if abs(start.x - end.x) < 1:
            points = [start, end]
        else:
            mid_y = _round1((start.y + end.y) / 2 + lane_offset)
            points = [
                start,
                Point2D(x=start.x, y=mid_y),
                Point2D(x=end.x, y=mid_y),
                end,
            ]

    path_d = compute_orthogonal_path(points, GEOMETRY_RULES["cornerRadius"])
    label_mask: PositionedLabelMask | None = None

    if label:
        if len(points) >= 4:
            mid_pt = Point2D(
                x=(points[1].x + points[2].x) / 2,
                y=(points[1].y + points[2].y) / 2,
            )
        else:
            mid_pt = Point2D(
                x=(start.x + end.x) / 2,
                y=(start.y + end.y) / 2,
            )

        label_w = min(180, estimate_text_width(label, 9, True) + 12)
        label_h = 14
        is_vertical_mid = len(points) >= 4 and abs(points[1].x - points[2].x) < 1
        raw_mask_x = _js_round((start.x + end.x) / 2 - label_w / 2)
        if abs(end.x - start.x) > label_w + 12:
            mask_x = max(
                min(start.x, end.x) + 6,
                min(max(start.x, end.x) - label_w - 6, raw_mask_x),
            )
        elif is_vertical_mid:
            mask_x = _js_round(mid_pt.x + 8)
        else:
            mask_x = raw_mask_x

        mask_y = (
            _js_round(mid_pt.y - label_h / 2)
            if is_vertical_mid
            else _js_round(mid_pt.y - label_h - GEOMETRY_RULES["idealLabelConnectorGap"])
        )

        label_mask = PositionedLabelMask(
            id=f"mask-{edge_id}",
            text=label,
            x=mask_x,
            y=mask_y,
            width=label_w,
            height=label_h,
            edge_id=edge_id,
        )

    return PositionedEdge(
        id=edge_id,
        from_node=from_rect.id,
        to=to_rect.id,
        points=points,
        path_d=path_d,
        label=label,
        label_mask=label_mask,
        role=role,
        style=style,
        bidirectional=bidirectional,
        step=step,
    )


def render_defs(tokens: DesignTokens, dotted_paper: bool) -> str:
    dot_pattern = (
        f'<pattern id="dd-dots" width="22" height="22" patternUnits="userSpaceOnUse">'
        f'<circle cx="1" cy="1" r="0.9" fill="{tokens.rule}"/></pattern>'
        if dotted_paper
        else ""
    )
    return (
        "<defs>\n"
        f"  {dot_pattern}\n"
        '  <marker id="dd-arrow" markerWidth="8" markerHeight="6" '
        'refX="7" refY="3" orient="auto">\n'
        f'    <polygon points="0 0, 8 3, 0 6" fill="{tokens.muted}"/>\n'
        "  </marker>\n"
        '  <marker id="dd-arrow-accent" markerWidth="8" markerHeight="6" refX="7" refY="3" '
        'orient="auto">\n'
        f'    <polygon points="0 0, 8 3, 0 6" fill="{tokens.accent}"/>\n'
        "  </marker>\n"
        '  <marker id="dd-arrow-link" markerWidth="8" markerHeight="6" refX="7" refY="3" '
        'orient="auto">\n'
        f'    <polygon points="0 0, 8 3, 0 6" fill="{tokens.link}"/>\n'
        "  </marker>\n"
        '  <marker id="dd-arrow-start" markerWidth="8" markerHeight="6" refX="1" refY="3" '
        'orient="auto">\n'
        f'    <polygon points="8 0, 0 3, 8 6" fill="{tokens.muted}"/>\n'
        "  </marker>\n"
        "</defs>"
    )


def render_zone_svg(
    zone: PositionedZone,
    tokens: DesignTokens,
    typo: TypographyTokens,
) -> str:
    stroke = tokens.accent if zone.accent else tokens.rule_solid
    fill = tokens.accent_tint if zone.accent else tokens.paper2
    eyebrow = zone.eyebrow or zone.label
    text_fill = tokens.accent if zone.accent else tokens.soft
    return (
        f'<g class="dd-zone" data-zone-id="{escape_xml(zone.id)}">\n'
        f'  <rect x="{fmt_num(zone.x)}" y="{fmt_num(zone.y)}" '
        f'width="{fmt_num(zone.width)}" height="{fmt_num(zone.height)}" '
        f'rx="10" fill="{fill}" stroke="{stroke}" stroke-width="1" stroke-dasharray="5,4"/>\n'
        f'  <text x="{fmt_num(zone.x + 12)}" y="{fmt_num(zone.y + 18)}" '
        f'font-family="{escape_xml(typo.mono_font)}" font-size="9" font-weight="600" '
        f'letter-spacing="0.14em" fill="{text_fill}">{escape_xml(eyebrow.upper())}</text>\n'
        "</g>"
    )


def render_edge_svg(
    edge: PositionedEdge,
    tokens: DesignTokens,
    typo: TypographyTokens,
    animated: bool,
) -> str:
    if edge.role == "accent":
        stroke = tokens.accent
        marker_id = "dd-arrow-accent"
    elif edge.role == "link":
        stroke = tokens.link
        marker_id = "dd-arrow-link"
    elif edge.role == "danger":
        stroke = "#dc2626"
        marker_id = "dd-arrow"
    else:
        stroke = tokens.muted
        marker_id = "dd-arrow"

    if edge.style == "dashed":
        dash = ' stroke-dasharray="5,4"'
    elif edge.style == "dotted":
        dash = ' stroke-dasharray="2,3"'
    else:
        dash = ""

    marker_start = ' marker-start="url(#dd-arrow-start)"' if edge.bidirectional else ""
    motion_attr = (
        f' data-motion-item="true" data-step="{edge.step}"' if animated and edge.step else ""
    )

    label_markup = ""
    if edge.label_mask:
        lm = edge.label_mask
        label_markup = (
            f'<rect class="dd-label-mask" x="{fmt_num(lm.x)}" y="{fmt_num(lm.y)}" '
            f'width="{fmt_num(lm.width)}" height="{fmt_num(lm.height)}" '
            f'rx="3" fill="{tokens.paper}"/>\n'
            f'  <text x="{fmt_num(lm.x + lm.width / 2)}" y="{fmt_num(lm.y + 10)}" '
            f'text-anchor="middle" font-family="{escape_xml(typo.mono_font)}" '
            f'font-size="8.5" fill="{stroke}">'
            f"{escape_xml(truncate_text(lm.text, 26))}</text>"
        )

    return (
        f'<g class="dd-edge" data-edge-id="{escape_xml(edge.id)}"{motion_attr}>\n'
        f'  <path d="{edge.path_d}" fill="none" stroke="{stroke}" stroke-width="1.5"'
        f'{dash} marker-end="url(#{marker_id})"{marker_start}/>\n'
        f"  {label_markup}\n"
        "</g>"
    )


def render_node_svg(
    node: PositionedRect,
    tokens: DesignTokens,
    typo: TypographyTokens,
    *,
    show_sublabels: bool = True,
    show_badges: bool = True,
    animated: bool = False,
) -> str:
    is_focal = bool(node.focal or node.status in ("added", "active"))
    is_removed = node.status == "removed"
    is_blocked = node.status == "blocked"

    stroke = (
        tokens.accent
        if is_focal
        else ("#dc2626" if is_blocked or is_removed else tokens.rule_solid)
    )
    fill = tokens.accent_tint if is_focal else tokens.paper
    stroke_dash = ' stroke-dasharray="4,3"' if is_removed else ""
    stroke_width = "1.8" if is_focal else "1.2"
    motion_attr = (
        f' data-motion-item="true" data-step="{node.step}"' if animated and node.step else ""
    )

    if node.shape == "diamond":
        cx = node.x + node.width / 2
        cy = node.y + node.height / 2
        pts = (
            f"{fmt_num(cx)},{fmt_num(node.y)} "
            f"{fmt_num(node.x + node.width)},{fmt_num(cy)} "
            f"{fmt_num(cx)},{fmt_num(node.y + node.height)} "
            f"{fmt_num(node.x)},{fmt_num(cy)}"
        )
        shape_el = (
            f'<polygon class="dd-node-box" points="{pts}" fill="{fill}" '
            f'stroke="{stroke}" stroke-width="{stroke_width}"{stroke_dash}/>'
        )
    elif node.shape == "pill":
        rx = _js_round(node.height / 2)
        shape_el = (
            f'<rect class="dd-node-box" x="{fmt_num(node.x)}" y="{fmt_num(node.y)}" '
            f'width="{fmt_num(node.width)}" height="{fmt_num(node.height)}" rx="{rx}" '
            f'fill="{fill}" stroke="{stroke}" stroke-width="{stroke_width}"{stroke_dash}/>'
        )
    else:
        shape_el = (
            f'<rect class="dd-node-box" x="{fmt_num(node.x)}" y="{fmt_num(node.y)}" '
            f'width="{fmt_num(node.width)}" height="{fmt_num(node.height)}" rx="8" '
            f'fill="{fill}" stroke="{stroke}" stroke-width="{stroke_width}"{stroke_dash}/>'
        )

    has_compartments = bool(
        (node.fields and len(node.fields) > 0) or (node.methods and len(node.methods) > 0)
    )
    icon_markup = (
        ""
        if node.shape == "diamond"
        else render_semantic_icon(
            node.kind,
            node.x + 10,
            node.y + 12,
            tokens.accent if is_focal else tokens.muted,
        )
    )
    text_x = node.x + node.width / 2 if node.shape == "diamond" else node.x + 32
    anchor = ' text-anchor="middle"' if node.shape == "diamond" else ""
    max_label_chars = max(
        10,
        math.floor((node.width - (24 if node.shape == "diamond" else 44)) / 6.8),
    )

    if has_compartments:
        header_y = node.y + 22
        lines = [
            f'<text x="{fmt_num(text_x)}" y="{fmt_num(header_y)}" '
            f'font-family="{escape_xml(typo.body_font)}" font-size="12" font-weight="600" '
            f'fill="{tokens.ink}">{escape_xml(truncate_text(node.label, max_label_chars))}</text>',
            f'<line x1="{fmt_num(node.x)}" y1="{fmt_num(node.y + 32)}" '
            f'x2="{fmt_num(node.x + node.width)}" y2="{fmt_num(node.y + 32)}" '
            f'stroke="{tokens.rule}" stroke-width="1"/>',
        ]
        cur_y = node.y + 46
        for field_text in (node.fields or [])[:6]:
            lines.append(
                f'<text x="{fmt_num(node.x + 10)}" y="{fmt_num(cur_y)}" '
                f'font-family="{escape_xml(typo.mono_font)}" font-size="9.5" '
                f'fill="{tokens.muted}">'
                f"{escape_xml(truncate_text(field_text, max_label_chars + 4))}</text>"
            )
            cur_y += 14
        if node.methods:
            lines.append(
                f'<line x1="{fmt_num(node.x)}" y1="{fmt_num(cur_y - 6)}" '
                f'x2="{fmt_num(node.x + node.width)}" y2="{fmt_num(cur_y - 6)}" '
                f'stroke="{tokens.rule}" stroke-width="1"/>'
            )
            cur_y += 8
            for method_text in node.methods[:4]:
                lines.append(
                    f'<text x="{fmt_num(node.x + 10)}" y="{fmt_num(cur_y)}" '
                    f'font-family="{escape_xml(typo.mono_font)}" font-size="9.5" '
                    f'fill="{tokens.soft}">'
                    f"{escape_xml(truncate_text(method_text, max_label_chars + 4))}</text>"
                )
                cur_y += 14
        body_text = "\n  ".join(lines)
    else:
        label_y = (
            node.y + 24 if (show_sublabels and node.sublabel) else node.y + node.height / 2 + 4
        )
        sub_y = node.y + 42
        sub_markup = (
            f'\n  <text x="{fmt_num(text_x)}" y="{fmt_num(sub_y)}"{anchor} '
            f'font-family="{escape_xml(typo.mono_font)}" font-size="9" fill="{tokens.soft}">'
            f"{escape_xml(truncate_text(node.sublabel, max_label_chars + 4))}</text>"
            if show_sublabels and node.sublabel
            else ""
        )
        body_text = (
            f'<text x="{fmt_num(text_x)}" y="{fmt_num(label_y)}"{anchor} '
            f'font-family="{escape_xml(typo.body_font)}" font-size="12" font-weight="600" '
            f'fill="{tokens.ink}">{escape_xml(truncate_text(node.label, max_label_chars))}'
            f"</text>{sub_markup}"
        )

    badge_text = node.badge or (
        node.status.upper() if node.status and node.status != "normal" else ""
    )
    badge_markup = ""
    if show_badges and badge_text:
        bw = min(64, estimate_text_width(badge_text, 8, True) + 10)
        bx = node.x + node.width - bw - 6
        by = node.y + 6
        badge_fill = tokens.accent if is_focal else tokens.muted
        badge_markup = (
            f'<rect class="dd-badge" x="{fmt_num(bx)}" y="{fmt_num(by)}" width="{bw}" '
            f'height="13" rx="3" fill="{tokens.paper2}" stroke="{stroke}" stroke-width="0.75"/>\n'
            f'  <text x="{fmt_num(bx + bw / 2)}" y="{fmt_num(by + 9.5)}" text-anchor="middle" '
            f'font-family="{escape_xml(typo.mono_font)}" font-size="7.5" font-weight="600" '
            f'fill="{badge_fill}">{escape_xml(truncate_text(badge_text, 8))}</text>'
        )

    return (
        f'<g class="dd-node" data-node-id="{escape_xml(node.id)}"{motion_attr}>\n'
        f"  {shape_el}\n"
        f"  {icon_markup}\n"
        f"  {body_text}\n"
        f"  {badge_markup}\n"
        "</g>"
    )
