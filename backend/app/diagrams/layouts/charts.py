"""Cartesian, radial, and matrix/grid chart layout families from layouts.ts."""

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
    DiagramSeries,
    DiagramSeriesValue,
    LayoutResult,
    MatrixData,
    PositionedRect,
    QuadrantAxes,
)
from app.models.profile import DesignTokens, TypographyTokens


def layout_cartesian_chart(
    doc: DiagramDocument,
    base_w: int,
    base_h: int,
    tokens: DesignTokens,
    typo: TypographyTokens,
) -> LayoutResult:
    pad_l = 86
    pad_r = 54
    pad_t = 52
    pad_b = 64
    plot_w = base_w - pad_l - pad_r
    plot_h = base_h - pad_t - pad_b
    parts: list[str] = []
    custom_bounds: list[CustomGeometryItem] = []

    if doc.type in ("quadrant", "wardley"):
        mid_x = pad_l + plot_w / 2
        mid_y = pad_t + plot_h / 2
        parts.append(
            f'<rect x="{pad_l}" y="{pad_t}" width="{plot_w}" height="{plot_h}" rx="6" '
            f'fill="{tokens.paper2}" stroke="{tokens.rule_solid}" stroke-width="1"/>'
        )
        parts.append(
            f'<line x1="{fmt_num(mid_x)}" y1="{pad_t}" x2="{fmt_num(mid_x)}" '
            f'y2="{pad_t + plot_h}" stroke="{tokens.rule_solid}" stroke-dasharray="4,4"/>'
        )
        parts.append(
            f'<line x1="{pad_l}" y1="{fmt_num(mid_y)}" x2="{pad_l + plot_w}" '
            f'y2="{fmt_num(mid_y)}" stroke="{tokens.rule_solid}" stroke-dasharray="4,4"/>'
        )

        axes = doc.quadrant_axes or (
            QuadrantAxes(
                x_low="Genesis",
                x_high="Commodity",
                y_low="Invisible",
                y_high="Visible Value",
            )
            if doc.type == "wardley"
            else QuadrantAxes(
                x_low="Low Effort",
                x_high="High Effort",
                y_low="Low Impact",
                y_high="High Impact",
            )
        )

        parts.append(
            f'<text x="{pad_l + 10}" y="{pad_t + 18}" font-family="{escape_xml(typo.mono_font)}" '
            f'font-size="9" fill="{tokens.soft}">{escape_xml(axes.y_high.upper())}</text>'
        )
        parts.append(
            f'<text x="{pad_l + plot_w - 10}" y="{pad_t + plot_h - 10}" text-anchor="end" '
            f'font-family="{escape_xml(typo.mono_font)}" font-size="9" fill="{tokens.soft}">'
            f"{escape_xml(axes.x_high.upper())}</text>"
        )
        parts.append(
            f'<text x="{pad_l + 10}" y="{pad_t + plot_h - 10}" '
            f'font-family="{escape_xml(typo.mono_font)}" font-size="9" fill="{tokens.soft}">'
            f"{escape_xml(axes.x_low.upper())} / {escape_xml(axes.y_low.upper())}</text>"
        )

        for i, n in enumerate(doc.nodes):
            raw_x = (
                (n.x / 100.0 if n.x > 1 else n.x) if n.x is not None else 0.2 + ((i * 0.23) % 0.65)
            )
            raw_y = (
                (n.y / 100.0 if n.y > 1 else n.y) if n.y is not None else 0.25 + ((i * 0.19) % 0.55)
            )
            nx = max(0.08, min(0.92, raw_x))
            ny = max(0.08, min(0.92, raw_y))
            cx = _js_round(pad_l + nx * plot_w)
            cy = _js_round(pad_t + (1.0 - ny) * plot_h)
            col = tokens.accent if n.focal else tokens.link
            r = 8 if n.focal else 6
            parts.append(
                f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{col}" '
                f'stroke="{tokens.paper}" stroke-width="2"/>'
            )
            parts.append(
                f'<text x="{cx + 12}" y="{cy + 4}" font-family="{escape_xml(typo.body_font)}" '
                f'font-size="11" font-weight="600" fill="{tokens.ink}">'
                f"{escape_xml(truncate_text(n.label, 24))}</text>"
            )
    else:
        parts.append(
            f'<line x1="{pad_l}" y1="{pad_t}" x2="{pad_l}" y2="{pad_t + plot_h}" '
            f'stroke="{tokens.rule_solid}" stroke-width="1.2"/>'
        )
        parts.append(
            f'<line x1="{pad_l}" y1="{pad_t + plot_h}" x2="{pad_l + plot_w}" '
            f'y2="{pad_t + plot_h}" stroke="{tokens.rule_solid}" stroke-width="1.2"/>'
        )

        series = (
            doc.series
            if doc.series
            else [
                DiagramSeries(
                    name="Metric",
                    focal=True,
                    values=[
                        DiagramSeriesValue(
                            label=n.label,
                            value=n.value if n.value is not None else (i + 1) * 20,
                        )
                        for i, n in enumerate(doc.nodes)
                    ],
                )
            ]
        )

        if doc.type == "waterfall":
            running_vals: list[float] = []
            acc = 0.0
            for v in series[0].values:
                acc += v.value
                running_vals.append(acc)
            all_vals = running_vals
        else:
            all_vals = [v.value for s in series for v in s.values]

        max_val = max([10.0, *all_vals, 1.0])
        min_val = min([0.0, *all_vals])
        span = max(1.0, max_val - min_val)

        for g in range(1, 5):
            gy = pad_t + (plot_h * g) / 4
            parts.append(
                f'<line x1="{pad_l}" y1="{fmt_num(gy)}" x2="{pad_l + plot_w}" '
                f'y2="{fmt_num(gy)}" stroke="{tokens.rule}" stroke-width="1"/>'
            )

        items = series[0].values if series else []
        slot_w = plot_w / max(1, len(items))

        if doc.type in ("bar", "waterfall"):
            running = 0.0
            for i, item in enumerate(items):
                bar_w = min(64.0, slot_w * 0.56)
                bx = _js_round(pad_l + i * slot_w + (slot_w - bar_w) / 2)
                start_val = running if doc.type == "waterfall" else 0.0
                end_val = running + item.value if doc.type == "waterfall" else item.value
                running = end_val
                y1 = pad_t + plot_h - ((max(start_val, end_val) - min_val) / span) * plot_h
                y2 = pad_t + plot_h - ((min(start_val, end_val) - min_val) / span) * plot_h
                bh = max(4.0, y2 - y1)
                fill = (
                    tokens.accent
                    if (i == 0 or item.value < 0)
                    else tokens.series[i % len(tokens.series)]
                )
                bar_x = bx
                bar_y = _js_round(y1)
                bar_width = _js_round(bar_w)
                bar_height = _js_round(bh)
                parts.append(
                    f'<rect x="{bar_x}" y="{bar_y}" width="{bar_width}" '
                    f'height="{bar_height}" rx="4" fill="{fill}"/>'
                )
                custom_bounds.append(
                    CustomGeometryItem(
                        id=f"bar-{i}",
                        kind="shape",
                        x=bar_x,
                        y=bar_y,
                        width=bar_width,
                        height=bar_height,
                    )
                )
                val_text = fmt_num(item.value)
                val_w = estimate_text_width(val_text, 9, True)
                val_baseline = bar_y - 6
                parts.append(
                    f'<text x="{fmt_num(bx + bar_w / 2)}" y="{val_baseline}" text-anchor="middle" '
                    f'font-family="{escape_xml(typo.mono_font)}" font-size="9" '
                    f'fill="{tokens.ink}">{val_text}</text>'
                )
                custom_bounds.append(
                    CustomGeometryItem(
                        id=f"bar-val-{i}",
                        kind="label",
                        text=val_text,
                        x=_js_round(bx + bar_w / 2 - val_w / 2),
                        y=val_baseline - 10,
                        width=val_w,
                        height=12,
                    )
                )
                cat_text = truncate_text(item.label, 12)
                cat_w = estimate_text_width(cat_text, 9, True)
                cat_baseline = pad_t + plot_h + 18
                parts.append(
                    f'<text x="{fmt_num(bx + bar_w / 2)}" y="{cat_baseline}" text-anchor="middle" '
                    f'font-family="{escape_xml(typo.mono_font)}" font-size="9" '
                    f'fill="{tokens.muted}">{escape_xml(cat_text)}</text>'
                )
                custom_bounds.append(
                    CustomGeometryItem(
                        id=f"bar-cat-{i}",
                        kind="label",
                        text=cat_text,
                        x=_js_round(bx + bar_w / 2 - cat_w / 2),
                        y=cat_baseline - 10,
                        width=cat_w,
                        height=12,
                    )
                )
        elif doc.type == "scatter":
            for si, s in enumerate(series):
                col = tokens.accent if s.focal else tokens.series[si % len(tokens.series)]
                for i, v in enumerate(s.values):
                    cx = _js_round(pad_l + ((i + 0.5) / max(1, len(s.values))) * plot_w)
                    cy = _js_round(pad_t + plot_h - ((v.value - min_val) / span) * plot_h)
                    r = max(5.0, min(18.0, v.size if v.size is not None else 6.0))
                    parts.append(
                        f'<circle cx="{cx}" cy="{cy}" r="{fmt_num(r)}" fill="{col}" '
                        f'fill-opacity="0.75" stroke="{tokens.paper}" stroke-width="1.5"/>'
                    )
                    parts.append(
                        f'<text x="{cx}" y="{fmt_num(cy - r - 4)}" text-anchor="middle" '
                        f'font-family="{escape_xml(typo.mono_font)}" font-size="8.5" '
                        f'fill="{tokens.muted}">{escape_xml(truncate_text(v.label, 10))}</text>'
                    )
        else:
            for si, s in enumerate(series):
                col = tokens.accent if s.focal else tokens.series[si % len(tokens.series)]
                pts = [
                    (
                        _js_round(pad_l + ((i + 0.5) / max(1, len(s.values))) * plot_w),
                        _js_round(pad_t + plot_h - ((v.value - min_val) / span) * plot_h),
                        v.label,
                    )
                    for i, v in enumerate(s.values)
                ]
                if len(pts) > 1:
                    d = " ".join(
                        f"{'M' if i == 0 else 'L'} {px} {py}" for i, (px, py, _) in enumerate(pts)
                    )
                    parts.append(f'<path d="{d}" fill="none" stroke="{col}" stroke-width="2.2"/>')
                for px, py, lbl in pts:
                    parts.append(
                        f'<circle cx="{px}" cy="{py}" r="4.5" fill="{col}" '
                        f'stroke="{tokens.paper}" stroke-width="1.5"/>'
                    )
                    if si == 0:
                        lbl_text = truncate_text(lbl, 12)
                        lbl_w = estimate_text_width(lbl_text, 9, True)
                        lbl_baseline = pad_t + plot_h + 18
                        parts.append(
                            f'<text x="{px}" y="{lbl_baseline}" text-anchor="middle" '
                            f'font-family="{escape_xml(typo.mono_font)}" font-size="9" '
                            f'fill="{tokens.muted}">{escape_xml(lbl_text)}</text>'
                        )
                        custom_bounds.append(
                            CustomGeometryItem(
                                id=f"line-lbl-{px}",
                                kind="label",
                                text=lbl_text,
                                x=_js_round(px - lbl_w / 2),
                                y=lbl_baseline - 10,
                                width=lbl_w,
                                height=12,
                            )
                        )

    return LayoutResult(
        width=base_w,
        height=base_h,
        nodes=[],
        zones=[],
        edges=[],
        custom_svg="\n".join(parts),
        custom_bounds=custom_bounds,
        block_registry=build_block_registry(doc, base_w, base_h, [], []),
    )


def layout_radial_chart(
    doc: DiagramDocument,
    base_w: int,
    base_h: int,
    tokens: DesignTokens,
    typo: TypographyTokens,
) -> LayoutResult:
    cx = _js_round(base_w / 2)
    cy = _js_round(base_h / 2)
    radius = min(base_w, base_h) * 0.34
    parts: list[str] = []
    custom_bounds: list[CustomGeometryItem] = []

    if doc.type == "loop":
        steps = (
            doc.nodes
            if doc.nodes
            else [
                DiagramNode(id="1", label="Observe", kind="process"),
                DiagramNode(id="2", label="Orient", kind="process"),
                DiagramNode(id="3", label="Decide", kind="decision"),
                DiagramNode(id="4", label="Act", kind="service"),
            ]
        )
        parts.append(
            f'<circle cx="{cx}" cy="{cy}" r="{_js_round(radius * 0.42)}" '
            f'fill="{tokens.accent_tint}" stroke="{tokens.accent}" stroke-width="1.5"/>'
        )
        parts.append(
            f'<text x="{cx}" y="{cy + 4}" text-anchor="middle" '
            f'font-family="{escape_xml(typo.body_font)}" font-size="12" font-weight="600" '
            f'fill="{tokens.ink}">{escape_xml(truncate_text(doc.title, 18))}</text>'
        )

        nodes: list[PositionedRect] = []
        r_round = _js_round(radius)
        for i, s in enumerate(steps):
            angle = (i / len(steps)) * math.pi * 2 - math.pi / 2
            nx = _js_round(cx + math.cos(angle) * radius - 75)
            ny = _js_round(cy + math.sin(angle) * radius - 26)
            nodes.append(
                PositionedRect(
                    id=s.id,
                    label=s.label,
                    sublabel=s.sublabel,
                    kind=s.kind,
                    x=nx,
                    y=ny,
                    width=150,
                    height=52,
                    focal=s.focal,
                    step=i + 1,
                    shape="pill",
                )
            )
            next_angle = ((i + 1) / len(steps)) * math.pi * 2 - math.pi / 2
            a1 = angle + 0.25
            a2 = next_angle - 0.25
            x1 = _js_round(cx + math.cos(a1) * radius)
            y1 = _js_round(cy + math.sin(a1) * radius)
            x2 = _js_round(cx + math.cos(a2) * radius)
            y2 = _js_round(cy + math.sin(a2) * radius)
            parts.append(
                f'<path d="M {x1} {y1} A {r_round} {r_round} 0 0 1 {x2} {y2}" fill="none" '
                f'stroke="{tokens.accent}" stroke-width="1.6" marker-end="url(#dd-arrow-accent)"/>'
            )

        return LayoutResult(
            width=base_w,
            height=base_h,
            nodes=nodes,
            zones=[],
            edges=[],
            custom_svg="\n".join(parts),
            block_registry=build_block_registry(doc, base_w, base_h, nodes, []),
        )

    cats = (
        doc.categories
        if len(doc.categories) >= 3
        else ["Latency", "Reliability", "Cost", "DX", "Security"]
    )
    for ring in range(1, 5):
        r = (radius * ring) / 4
        parts.append(
            f'<circle cx="{cx}" cy="{cy}" r="{_js_round(r)}" fill="none" '
            f'stroke="{tokens.rule}" stroke-width="1"/>'
        )

    for i, c in enumerate(cats):
        ang = (i / len(cats)) * math.pi * 2 - math.pi / 2
        x2 = _js_round(cx + math.cos(ang) * radius)
        y2 = _js_round(cy + math.sin(ang) * radius)
        lx = _js_round(cx + math.cos(ang) * (radius + 22))
        ly = _js_round(cy + math.sin(ang) * (radius + 22))
        cat_w = estimate_text_width(c, 9.5, True)
        parts.append(
            f'<line x1="{cx}" y1="{cy}" x2="{x2}" y2="{y2}" '
            f'stroke="{tokens.rule_solid}" stroke-width="1"/>'
        )
        parts.append(
            f'<text x="{lx}" y="{ly + 4}" text-anchor="middle" '
            f'font-family="{escape_xml(typo.mono_font)}" font-size="9.5" '
            f'fill="{tokens.muted}">{escape_xml(c)}</text>'
        )
        custom_bounds.append(
            CustomGeometryItem(
                id=f"radial-cat-{i}",
                kind="label",
                text=c,
                x=_js_round(lx - cat_w / 2),
                y=ly - 6,
                width=cat_w,
                height=12,
            )
        )

    series = (
        doc.series
        if doc.series
        else [
            DiagramSeries(
                name="Score",
                focal=True,
                values=[
                    DiagramSeriesValue(label=label, value=60 + ((i * 13) % 35))
                    for i, label in enumerate(cats)
                ],
            )
        ]
    )

    for si, s in enumerate(series):
        col = tokens.accent if s.focal else tokens.series[si % len(tokens.series)]
        pts: list[tuple[int, int]] = []
        for i, _cat in enumerate(cats):
            val = s.values[i].value if i < len(s.values) else 50.0
            ratio = max(0.1, min(1.0, val / 100.0))
            ang = (i / len(cats)) * math.pi * 2 - math.pi / 2
            pts.append(
                (
                    _js_round(cx + math.cos(ang) * radius * ratio),
                    _js_round(cy + math.sin(ang) * radius * ratio),
                )
            )
        if doc.type == "polar":
            for px, py in pts:
                parts.append(
                    f'<line x1="{cx}" y1="{cy}" x2="{px}" y2="{py}" '
                    f'stroke="{col}" stroke-width="3"/>'
                )
                parts.append(f'<circle cx="{px}" cy="{py}" r="5" fill="{col}"/>')
        else:
            poly = " ".join(f"{px},{py}" for px, py in pts)
            parts.append(
                f'<polygon points="{poly}" fill="{col}" fill-opacity="0.18" '
                f'stroke="{col}" stroke-width="2"/>'
            )

    return LayoutResult(
        width=base_w,
        height=base_h,
        nodes=[],
        zones=[],
        edges=[],
        custom_svg="\n".join(parts),
        custom_bounds=custom_bounds,
        block_registry=build_block_registry(doc, base_w, base_h, [], []),
    )


def layout_matrix_grid(
    doc: DiagramDocument,
    base_w: int,
    base_h: int,
    tokens: DesignTokens,
    typo: TypographyTokens,
) -> LayoutResult:
    parts: list[str] = []
    custom_bounds: list[CustomGeometryItem] = []

    if doc.type == "unit-grid":
        total = 100
        raw_val = doc.nodes[0].value if doc.nodes and doc.nodes[0].value is not None else 68
        focal_count = max(0, min(100, int(raw_val)))
        cell_size = 32
        gap = 6
        grid_w = 10 * cell_size + 9 * gap
        start_x = _js_round((base_w - grid_w) / 2)
        start_y = 80
        for i in range(total):
            r = i // 10
            c = i % 10
            x = start_x + c * (cell_size + gap)
            y = start_y + r * (cell_size + gap)
            active = i < focal_count
            parts.append(
                f'<rect x="{x}" y="{y}" width="{cell_size}" height="{cell_size}" rx="4" '
                f'fill="{tokens.accent if active else tokens.paper2}" '
                f'stroke="{tokens.rule}" stroke-width="1"/>'
            )
        parts.append(
            f'<text x="{fmt_num(base_w / 2)}" y="{start_y + 10 * (cell_size + gap) + 28}" '
            f'text-anchor="middle" font-family="{escape_xml(typo.mono_font)}" font-size="11" '
            f'fill="{tokens.ink}">{focal_count}% ({focal_count}/100 units)</text>'
        )
    elif doc.type == "treemap":
        items = (
            doc.nodes
            if doc.nodes
            else [
                DiagramNode(id="a", label="Core Engine", value=45, kind="service", focal=True),
                DiagramNode(id="b", label="UI Shell", value=25, kind="service"),
                DiagramNode(id="c", label="Validators", value=18, kind="service"),
                DiagramNode(id="d", label="Exporters", value=12, kind="service"),
            ]
        )
        pad = 56
        area_w = base_w - pad * 2
        area_h = base_h - pad * 2
        total_val = sum(max(1.0, n.value if n.value is not None else 10.0) for n in items)
        cur_x = pad
        for idx, n in enumerate(items):
            ratio = max(1.0, n.value if n.value is not None else 10.0) / total_val
            remaining = pad + area_w - cur_x
            if remaining < 12:
                break
            w = (
                remaining
                if idx == len(items) - 1
                else min(remaining, max(40, _js_round(area_w * ratio)))
            )
            fill = tokens.accent_tint if n.focal else tokens.paper2
            stroke = tokens.accent if n.focal else tokens.rule_solid
            tile_id = f"treemap-tile-{idx}"
            parts.append(
                f'<rect x="{cur_x}" y="{pad}" width="{w - 4}" height="{area_h}" rx="6" '
                f'fill="{fill}" stroke="{stroke}" stroke-width="1.2"/>'
            )
            custom_bounds.append(
                CustomGeometryItem(
                    id=tile_id,
                    kind="shape",
                    x=cur_x,
                    y=pad,
                    width=w - 4,
                    height=area_h,
                )
            )
            t_label = truncate_text(n.label, 18)
            t_w = estimate_text_width(t_label, 12, False)
            parts.append(
                f'<text x="{cur_x + 12}" y="{pad + 24}" '
                f'font-family="{escape_xml(typo.body_font)}" font-size="12" font-weight="600" '
                f'fill="{tokens.ink}">{escape_xml(t_label)}</text>'
            )
            custom_bounds.append(
                CustomGeometryItem(
                    id=f"treemap-lbl-{idx}",
                    kind="label",
                    text=t_label,
                    x=cur_x + 12,
                    y=pad + 14,
                    width=t_w,
                    height=14,
                    container_id=tile_id,
                )
            )
            parts.append(
                f'<text x="{cur_x + 12}" y="{pad + 42}" '
                f'font-family="{escape_xml(typo.mono_font)}" font-size="9.5" '
                f'fill="{tokens.soft}">{_js_round(ratio * 100)}%</text>'
            )
            cur_x += w
    else:
        matrix = doc.matrix or MatrixData(
            rows=["Analyst", "Engineer", "Admin", "Service"],
            cols=["Bronze", "Silver", "Gold", "Audit Log"],
            cells=[
                ["R", "R", "R", "—"],
                ["R/W", "R/W", "R", "R"],
                ["R/W", "R/W", "R/W", "R/W"],
                ["W", "R/W", "R", "W"],
            ],
        )
        pad_x = 140
        pad_y = 80
        cell_w = max(76, (base_w - pad_x - 60) // max(1, len(matrix.cols)))
        cell_h = 44

        for c, col in enumerate(matrix.cols):
            col_cx = pad_x + c * cell_w + cell_w / 2
            col_w = estimate_text_width(col, 10, True)
            parts.append(
                f'<text x="{fmt_num(col_cx)}" y="{pad_y - 14}" text-anchor="middle" '
                f'font-family="{escape_xml(typo.mono_font)}" font-size="10" font-weight="600" '
                f'fill="{tokens.ink}">{escape_xml(col)}</text>'
            )
            custom_bounds.append(
                CustomGeometryItem(
                    id=f"matrix-col-{c}",
                    kind="label",
                    text=col,
                    x=_js_round(col_cx - col_w / 2),
                    y=pad_y - 24,
                    width=col_w,
                    height=12,
                )
            )

        for r, row in enumerate(matrix.rows):
            y = pad_y + r * cell_h
            row_w = estimate_text_width(row, 11, False)
            parts.append(
                f'<text x="{pad_x - 14}" y="{fmt_num(y + cell_h / 2 + 4)}" text-anchor="end" '
                f'font-family="{escape_xml(typo.body_font)}" font-size="11" font-weight="600" '
                f'fill="{tokens.ink}">{escape_xml(row)}</text>'
            )
            custom_bounds.append(
                CustomGeometryItem(
                    id=f"matrix-row-{r}",
                    kind="label",
                    text=row,
                    x=_js_round(pad_x - 14 - row_w),
                    y=_js_round(y + cell_h / 2 - 6),
                    width=row_w,
                    height=12,
                )
            )
            for c, _ in enumerate(matrix.cols):
                row_cells = matrix.cells[r] if r < len(matrix.cells) else []
                val: float | str = row_cells[c] if c < len(row_cells) else ""
                x = pad_x + c * cell_w
                is_num = isinstance(val, (int, float)) and not isinstance(val, bool)
                strong = val > 60 if is_num else ("W" in str(val))
                cell_id = f"matrix-cell-{r}-{c}"
                parts.append(
                    f'<rect x="{x + 2}" y="{y + 2}" width="{cell_w - 4}" height="{cell_h - 4}" '
                    f'rx="4" fill="{tokens.accent_tint if strong else tokens.paper2}" '
                    f'stroke="{tokens.accent if strong else tokens.rule}" stroke-width="1"/>'
                )
                custom_bounds.append(
                    CustomGeometryItem(
                        id=cell_id,
                        kind="shape",
                        x=x + 2,
                        y=y + 2,
                        width=cell_w - 4,
                        height=cell_h - 4,
                    )
                )
                cell_text = fmt_num(val) if is_num else str(val)
                cell_text_w = estimate_text_width(cell_text, 10, True)
                parts.append(
                    f'<text x="{fmt_num(x + cell_w / 2)}" y="{fmt_num(y + cell_h / 2 + 4)}" '
                    f'text-anchor="middle" font-family="{escape_xml(typo.mono_font)}" '
                    f'font-size="10" fill="{tokens.accent if strong else tokens.muted}">'
                    f"{escape_xml(cell_text)}</text>"
                )
                custom_bounds.append(
                    CustomGeometryItem(
                        id=f"matrix-cell-lbl-{r}-{c}",
                        kind="label",
                        text=cell_text,
                        x=_js_round(x + cell_w / 2 - cell_text_w / 2),
                        y=_js_round(y + cell_h / 2 - 6),
                        width=cell_text_w,
                        height=12,
                        container_id=cell_id,
                    )
                )

    return LayoutResult(
        width=base_w,
        height=base_h,
        nodes=[],
        zones=[],
        edges=[],
        custom_svg="\n".join(parts),
        custom_bounds=custom_bounds,
        block_registry=build_block_registry(doc, base_w, base_h, [], []),
    )
