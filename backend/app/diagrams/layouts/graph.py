"""Graph, sequence, layers/medallion, and Sankey layout families from layouts.ts."""

from __future__ import annotations

from collections import deque

from app.diagrams.primitives import (
    _js_round,
    escape_xml,
    estimate_text_width,
    fmt_num,
    route_orthogonal_edge,
)
from app.diagrams.tokens import GEOMETRY_RULES
from app.models.diagram import (
    BlockBBox,
    BlockRegistry,
    BlockRegistryBlock,
    BlockRegistryConnection,
    DiagramDocument,
    DiagramEdge,
    DiagramNode,
    LayoutResult,
    NodeShape,
    PositionedEdge,
    PositionedRect,
    PositionedZone,
)
from app.models.profile import DesignTokens, TypographyTokens


def build_block_registry(
    doc: DiagramDocument,
    width: float,
    height: float,
    nodes: list[PositionedRect],
    edges: list[PositionedEdge],
) -> BlockRegistry:
    return BlockRegistry(
        version="1.0",
        diagram_id=doc.id or f"{doc.type}-diagram",
        type=doc.type,
        title=doc.title,
        width=width,
        height=height,
        blocks=[
            BlockRegistryBlock(
                id=n.id,
                kind=n.kind,
                label=n.label,
                sublabel=n.sublabel,
                bbox=BlockBBox(x=n.x, y=n.y, width=n.width, height=n.height),
                zone_id=n.zone_id,
            )
            for n in nodes
        ],
        connections=[
            BlockRegistryConnection(
                id=e.id,
                from_node=e.from_node,
                to=e.to,
                label=e.label,
                role=e.role,
            )
            for e in edges
        ],
    )


def _node_height_for(node: DiagramNode) -> int:
    fields = len(node.fields) if node.fields else 0
    methods = len(node.methods) if node.methods else 0
    if fields > 0 or methods > 0:
        return 44 + min(6, fields) * 14 + (14 + min(4, methods) * 14 if methods > 0 else 0)
    return GEOMETRY_RULES["defaultNodeHeight"]


def _node_width_for(node: DiagramNode) -> int:
    label_w = estimate_text_width(node.label, 12, False) + 52
    sub_w = estimate_text_width(node.sublabel, 9, True) + 52 if node.sublabel else 0
    field_w = max(
        (estimate_text_width(f, 9.5, True) + 28 for f in (node.fields or [])),
        default=0,
    )
    return max(
        GEOMETRY_RULES["defaultNodeWidth"],
        min(250, label_w, max(label_w, sub_w, field_w)),
    )


def _assign_topological_ranks(
    nodes: list[DiagramNode],
    edges: list[DiagramEdge],
) -> list[int]:
    idx_map = {n.id: i for i, n in enumerate(nodes)}
    in_deg = [0] * len(nodes)
    adj: list[list[int]] = [[] for _ in nodes]
    for e in edges:
        u = idx_map.get(e.from_node)
        v = idx_map.get(e.to)
        if u is not None and v is not None and u != v:
            adj[u].append(v)
            in_deg[v] += 1

    rank = [0] * len(nodes)
    q: deque[int] = deque(i for i in range(len(nodes)) if in_deg[i] == 0)
    if not q and nodes:
        q.append(0)

    visited: set[int] = set()
    while q:
        u = q.popleft()
        visited.add(u)
        for v in adj[u]:
            if rank[v] < rank[u] + 1:
                rank[v] = rank[u] + 1
            in_deg[v] -= 1
            if in_deg[v] <= 0 and v not in visited:
                q.append(v)

    for i in range(len(nodes)):
        if i not in visited:
            rank[i] = i % 3
    return rank


def _route_all_edges(
    doc: DiagramDocument,
    rect_map: dict[str, PositionedRect],
) -> list[PositionedEdge]:
    out_counts: dict[str, int] = {}
    in_counts: dict[str, int] = {}
    for e in doc.edges:
        out_counts[e.from_node] = out_counts.get(e.from_node, 0) + 1
        in_counts[e.to] = in_counts.get(e.to, 0) + 1

    out_idx: dict[str, int] = {}
    in_idx: dict[str, int] = {}
    positioned: list[PositionedEdge] = []

    for i, e in enumerate(doc.edges):
        from_rect = rect_map.get(e.from_node)
        to_rect = rect_map.get(e.to)
        if from_rect is None or to_rect is None:
            continue
        fi = out_idx.get(e.from_node, 0)
        out_idx[e.from_node] = fi + 1
        ti = in_idx.get(e.to, 0)
        in_idx[e.to] = ti + 1
        lane_offset = ((i % 3) - 1) * 14
        positioned.append(
            route_orthogonal_edge(
                e.id or f"e-{i}",
                from_rect,
                to_rect,
                from_index=fi,
                from_total=out_counts.get(e.from_node, 1),
                to_index=ti,
                to_total=in_counts.get(e.to, 1),
                label=e.label,
                role=e.role,
                style=e.style,
                bidirectional=e.bidirectional,
                step=e.step,
                lane_offset=lane_offset,
            )
        )
    return positioned


def _compute_zone_bounds(
    doc: DiagramDocument,
    rects: list[PositionedRect],
) -> list[PositionedZone]:
    zones: list[PositionedZone] = []
    pad = GEOMETRY_RULES["zonePadding"]
    for z in doc.zones:
        members = [r for r in rects if r.zone_id == z.id]
        if not members:
            continue
        min_x = min(m.x for m in members) - pad
        min_y = min(m.y for m in members) - pad - 14
        max_x = max(m.x + m.width for m in members) + pad
        max_y = max(m.y + m.height for m in members) + pad
        zones.append(
            PositionedZone(
                id=z.id,
                label=z.label,
                eyebrow=z.eyebrow,
                x=min_x,
                y=min_y,
                width=max_x - min_x,
                height=max_y - min_y,
                accent=z.accent,
            )
        )
    return zones


def layout_graph_family(
    doc: DiagramDocument,
    base_w: int,
    base_h: int,
    horizontal: bool,
    shape_override: NodeShape | None = None,
) -> LayoutResult:
    nodes = doc.nodes
    ranks = _assign_topological_ranks(nodes, doc.edges)
    cols: dict[int, list[DiagramNode]] = {}
    for n, r in zip(nodes, ranks, strict=True):
        cols.setdefault(r, []).append(n)

    sorted_ranks = sorted(cols.keys())
    pad_x = 64
    pad_y = 64
    gap_x = 108 if horizontal else 72
    gap_y = 56 if horizontal else 74

    positioned_nodes: list[PositionedRect] = []
    rect_map: dict[str, PositionedRect] = {}

    if horizontal:
        cur_x = pad_x
        for r in sorted_ranks:
            group = cols[r]
            col_w = max([_node_width_for(n) for n in group] + [GEOMETRY_RULES["defaultNodeWidth"]])
            total_h = sum(_node_height_for(n) for n in group) + (len(group) - 1) * gap_y
            cur_y = max(float(pad_y), (base_h - total_h) / 2)
            for n in group:
                w = _node_width_for(n)
                h = _node_height_for(n)
                rect = PositionedRect(
                    id=n.id,
                    label=n.label,
                    sublabel=n.sublabel,
                    kind=n.kind,
                    x=_js_round(cur_x + (col_w - w) / 2),
                    y=_js_round(cur_y),
                    width=w,
                    height=h,
                    zone_id=n.zone_id,
                    focal=n.focal,
                    badge=n.badge,
                    status=n.status,
                    fields=n.fields,
                    methods=n.methods,
                    step=n.step,
                    shape="diamond" if n.kind == "decision" else (shape_override or "rect"),
                )
                positioned_nodes.append(rect)
                rect_map[n.id] = rect
                cur_y += h + gap_y
            cur_x += col_w + gap_x
    else:
        cur_y = pad_y
        for r in sorted_ranks:
            group = cols[r]
            row_h = max(
                [_node_height_for(n) for n in group] + [GEOMETRY_RULES["defaultNodeHeight"]]
            )
            total_w = sum(_node_width_for(n) for n in group) + (len(group) - 1) * gap_x
            cur_x = max(float(pad_x), (base_w - total_w) / 2)
            for n in group:
                w = _node_width_for(n)
                h = _node_height_for(n)
                rect = PositionedRect(
                    id=n.id,
                    label=n.label,
                    sublabel=n.sublabel,
                    kind=n.kind,
                    x=_js_round(cur_x),
                    y=_js_round(cur_y + (row_h - h) / 2),
                    width=w,
                    height=h,
                    zone_id=n.zone_id,
                    focal=n.focal,
                    badge=n.badge,
                    status=n.status,
                    fields=n.fields,
                    methods=n.methods,
                    step=n.step,
                    shape="diamond" if n.kind == "decision" else (shape_override or "rect"),
                )
                positioned_nodes.append(rect)
                rect_map[n.id] = rect
                cur_x += w + gap_x
            cur_y += row_h + gap_y

    zones = _compute_zone_bounds(doc, positioned_nodes)
    edges = _route_all_edges(doc, rect_map)

    max_x = max(
        [float(base_w)]
        + [n.x + n.width + 60 for n in positioned_nodes]
        + [z.x + z.width + 40 for z in zones]
    )
    max_y = max(
        [float(base_h)]
        + [n.y + n.height + 60 for n in positioned_nodes]
        + [z.y + z.height + 40 for z in zones]
    )

    out_w = _js_round(max_x)
    out_h = _js_round(max_y)
    return LayoutResult(
        width=out_w,
        height=out_h,
        nodes=positioned_nodes,
        zones=zones,
        edges=edges,
        custom_svg="",
        block_registry=build_block_registry(doc, out_w, out_h, positioned_nodes, edges),
    )


def layout_sequence(
    doc: DiagramDocument,
    base_w: int,
    base_h: int,
    tokens: DesignTokens,
    typo: TypographyTokens,
) -> LayoutResult:
    actors = doc.nodes if doc.nodes else [DiagramNode(id="a", label="Client", kind="user")]
    pad_x = 70
    actor_w = 136
    actor_h = 44
    spacing = max(170, (base_w - pad_x * 2) // max(1, len(actors)))
    msg_gap = 54
    top_y = 48
    total_h = max(base_h, top_y + actor_h + 60 + len(doc.edges) * msg_gap + 50)
    total_w = max(base_w, pad_x * 2 + len(actors) * spacing)

    nodes: list[PositionedRect] = []
    actor_center_x: dict[str, float] = {}

    for i, a in enumerate(actors):
        x = pad_x + i * spacing
        nodes.append(
            PositionedRect(
                id=a.id,
                label=a.label,
                sublabel=a.sublabel,
                kind=a.kind,
                x=x,
                y=top_y,
                width=actor_w,
                height=actor_h,
                focal=a.focal,
                step=a.step,
                shape="rect",
            )
        )
        actor_center_x[a.id] = x + actor_w / 2

    parts: list[str] = []
    for a in actors:
        cx = actor_center_x[a.id]
        parts.append(
            f'<line x1="{fmt_num(cx)}" y1="{top_y + actor_h}" '
            f'x2="{fmt_num(cx)}" y2="{total_h - 36}" '
            f'stroke="{tokens.rule_solid}" stroke-width="1.2" stroke-dasharray="5,4"/>'
        )

    for idx, e in enumerate(doc.edges):
        x1 = actor_center_x.get(e.from_node)
        x2 = actor_center_x.get(e.to)
        if x1 is None or x2 is None:
            continue
        y = top_y + actor_h + 46 + idx * msg_gap
        if e.role == "accent":
            stroke, marker = tokens.accent, "dd-arrow-accent"
        elif e.role == "link":
            stroke, marker = tokens.link, "dd-arrow-link"
        else:
            stroke, marker = tokens.muted, "dd-arrow"
        dash = ' stroke-dasharray="5,4"' if e.style == "dashed" else ""

        if x1 == x2:
            d = (
                f"M {fmt_num(x1)} {y} L {fmt_num(x1 + 42)} {y} "
                f"L {fmt_num(x1 + 42)} {y + 22} L {fmt_num(x1)} {y + 22}"
            )
            parts.append(
                f'<path d="{d}" fill="none" stroke="{stroke}" stroke-width="1.5"'
                f'{dash} marker-end="url(#{marker})"/>'
            )
            if e.label:
                parts.append(
                    f'<text x="{fmt_num(x1 + 48)}" y="{y + 14}" '
                    f'font-family="{escape_xml(typo.mono_font)}" font-size="9" '
                    f'fill="{stroke}">{escape_xml(e.label)}</text>'
                )
        else:
            direction = 1 if x2 > x1 else -1
            parts.append(
                f'<line x1="{fmt_num(x1)}" y1="{y}" x2="{fmt_num(x2 - direction * 4)}" '
                f'y2="{y}" stroke="{stroke}" stroke-width="1.5"'
                f'{dash} marker-end="url(#{marker})"/>'
            )
            if e.label:
                mx = (x1 + x2) / 2
                lw = min(200, estimate_text_width(e.label, 9, True) + 12)
                parts.append(
                    f'<rect x="{fmt_num(mx - lw / 2)}" y="{y - 22}" width="{lw}" '
                    f'height="14" rx="3" fill="{tokens.paper}"/>'
                )
                parts.append(
                    f'<text x="{fmt_num(mx)}" y="{y - 12}" text-anchor="middle" '
                    f'font-family="{escape_xml(typo.mono_font)}" font-size="9" '
                    f'fill="{stroke}">{escape_xml(e.label)}</text>'
                )

    return LayoutResult(
        width=total_w,
        height=total_h,
        nodes=nodes,
        zones=[],
        edges=[],
        custom_svg="\n".join(parts),
        block_registry=build_block_registry(doc, total_w, total_h, nodes, []),
    )


def layout_layers_medallion(
    doc: DiagramDocument,
    base_w: int,
    base_h: int,
    tokens: DesignTokens,
    typo: TypographyTokens,
) -> LayoutResult:
    layers = doc.nodes if doc.nodes else [DiagramNode(id="l1", label="Layer 1", kind="service")]
    pad_x = 72
    pad_y = 48
    layer_w = base_w - pad_x * 2
    layer_h = max(
        66,
        min(92, (base_h - pad_y * 2 - (len(layers) - 1) * 18) // len(layers)),
    )
    total_h = max(base_h, pad_y * 2 + len(layers) * (layer_h + 18))

    nodes: list[PositionedRect] = []
    custom_parts: list[str] = []

    for i, layer in enumerate(layers):
        y = pad_y + i * (layer_h + 18)
        nodes.append(
            PositionedRect(
                id=layer.id,
                label=layer.label,
                sublabel=layer.sublabel,
                kind=layer.kind,
                x=pad_x,
                y=y,
                width=layer_w,
                height=layer_h,
                focal=layer.focal,
                badge=layer.badge if layer.badge is not None else f"TIER {i + 1}",
                status=layer.status,
                step=layer.step if layer.step is not None else i + 1,
                shape="rect",
            )
        )
        if i < len(layers) - 1:
            cx = pad_x + layer_w / 2
            custom_parts.append(
                f'<line x1="{fmt_num(cx)}" y1="{y + layer_h}" x2="{fmt_num(cx)}" '
                f'y2="{y + layer_h + 16}" stroke="{tokens.muted}" stroke-width="1.5" '
                'marker-end="url(#dd-arrow)"/>'
            )

    if doc.type == "requirement-traceability":
        custom_parts.append(
            f'<text x="{pad_x}" y="{pad_y - 12}" font-family="{escape_xml(typo.mono_font)}" '
            f'font-size="9" fill="{tokens.soft}">TRACEABILITY TIERS</text>'
        )

    return LayoutResult(
        width=base_w,
        height=total_h,
        nodes=nodes,
        zones=[],
        edges=[],
        custom_svg="\n".join(custom_parts),
        block_registry=build_block_registry(doc, base_w, total_h, nodes, []),
    )


def layout_sankey(
    doc: DiagramDocument,
    base_w: int,
    base_h: int,
    tokens: DesignTokens,
    typo: TypographyTokens,
) -> LayoutResult:
    graph = layout_graph_family(doc, base_w, base_h, True)
    parts: list[str] = []
    rect_map = {n.id: n for n in graph.nodes}
    for i, e in enumerate(doc.edges):
        a = rect_map.get(e.from_node)
        b = rect_map.get(e.to)
        if a is None or b is None:
            continue
        x1 = a.x + a.width
        y1 = a.y + a.height / 2
        x2 = b.x
        y2 = b.y + b.height / 2
        mx = (x1 + x2) / 2
        sw = max(4.0, min(28.0, (e.value if e.value is not None else 20) / 3))
        col = tokens.accent if e.role == "accent" else tokens.series[i % len(tokens.series)]
        parts.append(
            f'<path d="M {fmt_num(x1)} {fmt_num(y1)} C {fmt_num(mx)} {fmt_num(y1)}, '
            f'{fmt_num(mx)} {fmt_num(y2)}, {fmt_num(x2)} {fmt_num(y2)}" fill="none" '
            f'stroke="{col}" stroke-opacity="0.42" stroke-width="{fmt_num(sw)}"/>'
        )
        if e.label:
            parts.append(
                f'<text x="{fmt_num(mx)}" y="{fmt_num((y1 + y2) / 2 - 4)}" text-anchor="middle" '
                f'font-family="{escape_xml(typo.mono_font)}" font-size="8.5" '
                f'fill="{tokens.ink}">{escape_xml(e.label)}</text>'
            )

    return graph.model_copy(update={"edges": [], "custom_svg": "\n".join(parts)})
