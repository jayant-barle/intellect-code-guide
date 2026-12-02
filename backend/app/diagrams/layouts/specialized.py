"""Packet bitfield, Venn/pyramid, and axonometric layout families from layouts.ts."""

from __future__ import annotations

import math

from app.diagrams.layouts.graph import build_block_registry
from app.diagrams.primitives import (
    _js_round,
    escape_xml,
    estimate_text_width,
    fmt_num,
    truncate_text,
)
from app.models.diagram import (
    CustomGeometryItem,
    DiagramDocument,
    DiagramNode,
    DiagramPacketField,
    LayoutResult,
)
from app.models.profile import DesignTokens, TypographyTokens


def layout_packet_bitfield(
    doc: DiagramDocument,
    base_w: int,
    base_h: int,
    tokens: DesignTokens,
    typo: TypographyTokens,
) -> LayoutResult:
    fields = (
        doc.packet_fields
        if doc.packet_fields
        else [
            DiagramPacketField(name="Version", bits=4),
            DiagramPacketField(name="IHL", bits=4),
            DiagramPacketField(name="Type of Service", bits=8),
            DiagramPacketField(name="Total Length", bits=16, focal=True),
            DiagramPacketField(name="Identification", bits=16),
            DiagramPacketField(name="Flags", bits=3),
            DiagramPacketField(name="Fragment Offset", bits=13),
        ]
    )
    bits_per_row = 32
    pad_x = 64
    pad_y = 64
    row_w = base_w - pad_x * 2
    bit_w = row_w / bits_per_row
    row_h = 54
    parts: list[str] = []
    custom_bounds: list[CustomGeometryItem] = []

    for b in range(0, bits_per_row + 1, 4):
        bx = pad_x + b * bit_w
        parts.append(
            f'<text x="{fmt_num(bx)}" y="{pad_y - 12}" text-anchor="middle" '
            f'font-family="{escape_xml(typo.mono_font)}" font-size="8.5" '
            f'fill="{tokens.soft}">{b}</text>'
        )

    bit_cursor = 0
    row = 0
    for f in fields:
        remaining = f.bits
        while remaining > 0:
            avail = bits_per_row - bit_cursor
            take = min(remaining, avail)
            x = pad_x + bit_cursor * bit_w
            y = pad_y + row * (row_h + 12)
            w = take * bit_w
            field_id = f"pkt-{row}-{bit_cursor}"
            parts.append(
                f'<rect x="{fmt_num(x)}" y="{y}" width="{fmt_num(w)}" height="{row_h}" '
                f'fill="{tokens.accent_tint if f.focal else tokens.paper2}" '
                f'stroke="{tokens.accent if f.focal else tokens.rule_solid}" stroke-width="1.2"/>'
            )
            custom_bounds.append(
                CustomGeometryItem(
                    id=field_id,
                    kind="shape",
                    x=_js_round(x),
                    y=y,
                    width=_js_round(w),
                    height=row_h,
                )
            )
            field_text = truncate_text(f.name, max(4, math.floor(w / 7)))
            field_text_w = estimate_text_width(field_text, 11, False)
            parts.append(
                f'<text x="{fmt_num(x + w / 2)}" y="{y + 24}" text-anchor="middle" '
                f'font-family="{escape_xml(typo.body_font)}" font-size="11" font-weight="600" '
                f'fill="{tokens.ink}">{escape_xml(field_text)}</text>'
            )
            custom_bounds.append(
                CustomGeometryItem(
                    id=f"pkt-lbl-{row}-{bit_cursor}",
                    kind="label",
                    text=field_text,
                    x=_js_round(x + w / 2 - field_text_w / 2),
                    y=y + 14,
                    width=field_text_w,
                    height=12,
                    container_id=field_id,
                )
            )
            parts.append(
                f'<text x="{fmt_num(x + w / 2)}" y="{y + 40}" text-anchor="middle" '
                f'font-family="{escape_xml(typo.mono_font)}" font-size="8.5" '
                f'fill="{tokens.soft}">{take}b</text>'
            )
            bit_cursor += take
            remaining -= take
            if bit_cursor >= bits_per_row:
                bit_cursor = 0
                row += 1

    total_h = max(base_h, pad_y + (row + 1) * (row_h + 12) + 40)
    return LayoutResult(
        width=base_w,
        height=total_h,
        nodes=[],
        zones=[],
        edges=[],
        custom_svg="\n".join(parts),
        custom_bounds=custom_bounds,
        block_registry=build_block_registry(doc, base_w, total_h, [], []),
    )


def layout_venn_pyramid(
    doc: DiagramDocument,
    base_w: int,
    base_h: int,
    tokens: DesignTokens,
    typo: TypographyTokens,
) -> LayoutResult:
    parts: list[str] = []
    items = (
        doc.nodes
        if doc.nodes
        else [
            DiagramNode(id="1", label="Set A", kind="service", focal=True),
            DiagramNode(id="2", label="Set B", kind="service"),
            DiagramNode(id="3", label="Set C", kind="service"),
        ]
    )

    if doc.type == "venn":
        cx = base_w / 2
        cy = base_h / 2 + 10
        r = 120
        offsets = [(-68, 0), (68, 0)] if len(items) <= 2 else [(-62, -32), (62, -32), (0, 64)]
        for i, item in enumerate(items[:3]):
            dx, dy = offsets[i]
            col = tokens.accent if item.focal else tokens.series[i % len(tokens.series)]
            parts.append(
                f'<circle cx="{fmt_num(cx + dx)}" cy="{fmt_num(cy + dy)}" r="{r}" '
                f'fill="{col}" fill-opacity="0.16" stroke="{col}" stroke-width="1.8"/>'
            )
            parts.append(
                f'<text x="{fmt_num(cx + dx * 1.35)}" y="{fmt_num(cy + dy * 1.35)}" '
                f'text-anchor="middle" font-family="{escape_xml(typo.body_font)}" '
                f'font-size="13" font-weight="600" fill="{tokens.ink}">'
                f"{escape_xml(item.label)}</text>"
            )
    else:
        is_funnel = doc.variant == "funnel"
        count = min(6, len(items))
        pad_y = 56
        tier_h = (base_h - pad_y * 2) // max(1, count)
        max_w = base_w * 0.62
        for i, item in enumerate(items[:count]):
            ratio = 1.0 - i * 0.14 if is_funnel else 0.35 + (i / max(1, count - 1)) * 0.65
            w = _js_round(max_w * ratio)
            x = _js_round((base_w - w) / 2)
            y = pad_y + i * tier_h
            fill = tokens.accent_tint if item.focal else tokens.paper2
            stroke = tokens.accent if item.focal else tokens.rule_solid
            parts.append(
                f'<rect x="{x}" y="{y + 4}" width="{w}" height="{tier_h - 8}" rx="6" '
                f'fill="{fill}" stroke="{stroke}" stroke-width="1.2"/>'
            )
            parts.append(
                f'<text x="{fmt_num(base_w / 2)}" y="{fmt_num(y + tier_h / 2 + 4)}" '
                f'text-anchor="middle" font-family="{escape_xml(typo.body_font)}" '
                f'font-size="12" font-weight="600" fill="{tokens.ink}">'
                f"{escape_xml(item.label)}</text>"
            )

    return LayoutResult(
        width=base_w,
        height=base_h,
        nodes=[],
        zones=[],
        edges=[],
        custom_svg="\n".join(parts),
        block_registry=build_block_registry(doc, base_w, base_h, [], []),
    )


def layout_axonometric(
    doc: DiagramDocument,
    base_w: int,
    base_h: int,
    tokens: DesignTokens,
    typo: TypographyTokens,
) -> LayoutResult:
    items = (
        doc.nodes
        if doc.nodes
        else [
            DiagramNode(id="1", label="Application Tier", kind="service", focal=True),
            DiagramNode(id="2", label="API Mesh", kind="api"),
            DiagramNode(id="3", label="Storage Engine", kind="database"),
        ]
    )
    cx = base_w / 2
    parts: list[str] = []
    count = min(6, len(items))
    step_y = min(82, (base_h - 120) // max(1, count))

    for i, item in enumerate(items[:count]):
        cy = 110 + i * step_y
        rx = 160
        ry = 42
        top_pts = (
            f"{fmt_num(cx)},{cy - ry} {fmt_num(cx + rx)},{cy} "
            f"{fmt_num(cx)},{cy + ry} {fmt_num(cx - rx)},{cy}"
        )
        fill = tokens.accent_tint if item.focal else tokens.paper2
        stroke = tokens.accent if item.focal else tokens.rule_solid
        parts.append(
            f'<polygon points="{top_pts}" fill="{fill}" stroke="{stroke}" stroke-width="1.4"/>'
        )
        parts.append(
            f'<text x="{fmt_num(cx + rx + 24)}" y="{cy + 4}" '
            f'font-family="{escape_xml(typo.body_font)}" font-size="12" font-weight="600" '
            f'fill="{tokens.ink}">{escape_xml(item.label)}</text>'
        )

    return LayoutResult(
        width=base_w,
        height=base_h,
        nodes=[],
        zones=[],
        edges=[],
        custom_svg="\n".join(parts),
        block_registry=build_block_registry(doc, base_w, base_h, [], []),
    )
