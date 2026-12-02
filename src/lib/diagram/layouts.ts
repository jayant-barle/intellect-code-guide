import { getDiagramType } from "./registry.ts";
import { GEOMETRY_RULES, SIZE_DIMENSIONS } from "./tokens.ts";
import { escapeXml, estimateTextWidth, routeOrthogonalEdge, truncateText } from "./primitives.ts";
import type {
  BlockRegistry,
  CustomGeometryItem,
  DesignProfile,
  DesignTokens,
  DiagramDocument,
  DiagramNode,
  DiagramTypeId,
  LayoutResult,
  PositionedEdge,
  PositionedRect,
  PositionedZone,
  TypographyTokens,
} from "./types.ts";

function buildBlockRegistry(
  doc: DiagramDocument,
  width: number,
  height: number,
  nodes: PositionedRect[],
  edges: PositionedEdge[],
): BlockRegistry {
  return {
    version: "1.0",
    diagramId: doc.id || `${doc.type}-diagram`,
    type: doc.type,
    title: doc.title,
    width,
    height,
    blocks: nodes.map((n) => ({
      id: n.id,
      kind: n.kind,
      label: n.label,
      sublabel: n.sublabel,
      bbox: { x: n.x, y: n.y, width: n.width, height: n.height },
      zoneId: n.zoneId,
    })),
    connections: edges.map((e) => ({
      id: e.id,
      from: e.from,
      to: e.to,
      label: e.label,
      role: e.role,
    })),
  };
}

function nodeHeightFor(node: DiagramNode): number {
  const fields = node.fields?.length ?? 0;
  const methods = node.methods?.length ?? 0;
  if (fields > 0 || methods > 0) {
    return 44 + Math.min(6, fields) * 14 + (methods > 0 ? 14 + Math.min(4, methods) * 14 : 0);
  }
  return GEOMETRY_RULES.defaultNodeHeight;
}

function nodeWidthFor(node: DiagramNode): number {
  const labelW = estimateTextWidth(node.label, 12, false) + 52;
  const subW = node.sublabel ? estimateTextWidth(node.sublabel, 9, true) + 52 : 0;
  const fieldW = (node.fields ?? []).reduce(
    (max, f) => Math.max(max, estimateTextWidth(f, 9.5, true) + 28),
    0,
  );
  return Math.max(
    GEOMETRY_RULES.defaultNodeWidth,
    Math.min(250, labelW, Math.max(labelW, subW, fieldW)),
  );
}

function assignTopologicalRanks(nodes: DiagramNode[], edges: DiagramDocument["edges"]): number[] {
  const idxMap = new Map(nodes.map((n, i) => [n.id, i]));
  const inDeg = new Array(nodes.length).fill(0);
  const adj: number[][] = nodes.map(() => []);
  for (const e of edges) {
    const u = idxMap.get(e.from);
    const v = idxMap.get(e.to);
    if (u !== undefined && v !== undefined && u !== v) {
      adj[u].push(v);
      inDeg[v]++;
    }
  }
  const rank = new Array(nodes.length).fill(0);
  const q: number[] = [];
  for (let i = 0; i < nodes.length; i++) {
    if (inDeg[i] === 0) q.push(i);
  }
  if (q.length === 0 && nodes.length > 0) q.push(0);
  const visited = new Set<number>();
  let head = 0;
  while (head < q.length) {
    const u = q[head++];
    visited.add(u);
    for (const v of adj[u]) {
      if (rank[v] < rank[u] + 1) rank[v] = rank[u] + 1;
      inDeg[v]--;
      if (inDeg[v] <= 0 && !visited.has(v)) q.push(v);
    }
  }
  for (let i = 0; i < nodes.length; i++) {
    if (!visited.has(i)) rank[i] = i % 3;
  }
  return rank;
}

function routeAllEdges(
  doc: DiagramDocument,
  rectMap: Map<string, PositionedRect>,
): PositionedEdge[] {
  const outCounts = new Map<string, number>();
  const inCounts = new Map<string, number>();
  for (const e of doc.edges) {
    outCounts.set(e.from, (outCounts.get(e.from) ?? 0) + 1);
    inCounts.set(e.to, (inCounts.get(e.to) ?? 0) + 1);
  }
  const outIdx = new Map<string, number>();
  const inIdx = new Map<string, number>();

  const positioned: PositionedEdge[] = [];
  doc.edges.forEach((e, i) => {
    const fromRect = rectMap.get(e.from);
    const toRect = rectMap.get(e.to);
    if (!fromRect || !toRect) return;
    const fi = outIdx.get(e.from) ?? 0;
    outIdx.set(e.from, fi + 1);
    const ti = inIdx.get(e.to) ?? 0;
    inIdx.set(e.to, ti + 1);

    const laneOffset = ((i % 3) - 1) * 14;
    positioned.push(
      routeOrthogonalEdge(e.id || `e-${i}`, fromRect, toRect, {
        fromIndex: fi,
        fromTotal: outCounts.get(e.from) ?? 1,
        toIndex: ti,
        toTotal: inCounts.get(e.to) ?? 1,
        label: e.label,
        role: e.role,
        style: e.style,
        bidirectional: e.bidirectional,
        step: e.step,
        laneOffset,
      }),
    );
  });
  return positioned;
}

function computeZoneBounds(doc: DiagramDocument, rects: PositionedRect[]): PositionedZone[] {
  const zones: PositionedZone[] = [];
  for (const z of doc.zones) {
    const members = rects.filter((r) => r.zoneId === z.id);
    if (members.length === 0) continue;
    const pad = GEOMETRY_RULES.zonePadding;
    const minX = Math.min(...members.map((m) => m.x)) - pad;
    const minY = Math.min(...members.map((m) => m.y)) - pad - 14;
    const maxX = Math.max(...members.map((m) => m.x + m.width)) + pad;
    const maxY = Math.max(...members.map((m) => m.y + m.height)) + pad;
    zones.push({
      id: z.id,
      label: z.label,
      eyebrow: z.eyebrow,
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
      accent: z.accent,
    });
  }
  return zones;
}

function layoutGraphFamily(
  doc: DiagramDocument,
  baseW: number,
  baseH: number,
  horizontal: boolean,
  shapeOverride?: PositionedRect["shape"],
): LayoutResult {
  const nodes = doc.nodes;
  const ranks = assignTopologicalRanks(nodes, doc.edges);
  const cols = new Map<number, DiagramNode[]>();
  nodes.forEach((n, i) => {
    const r = ranks[i];
    const list = cols.get(r) ?? [];
    list.push(n);
    cols.set(r, list);
  });

  const sortedRanks = Array.from(cols.keys()).sort((a, b) => a - b);
  const padX = 64;
  const padY = 64;
  const gapX = horizontal ? 108 : 72;
  const gapY = horizontal ? 56 : 74;

  const positionedNodes: PositionedRect[] = [];
  const rectMap = new Map<string, PositionedRect>();

  if (horizontal) {
    let curX = padX;
    for (const r of sortedRanks) {
      const group = cols.get(r)!;
      const colW = Math.max(...group.map(nodeWidthFor), GEOMETRY_RULES.defaultNodeWidth);
      const totalH = group.reduce((s, n) => s + nodeHeightFor(n), 0) + (group.length - 1) * gapY;
      let curY = Math.max(padY, (baseH - totalH) / 2);
      for (const n of group) {
        const w = nodeWidthFor(n);
        const h = nodeHeightFor(n);
        const rect: PositionedRect = {
          id: n.id,
          label: n.label,
          sublabel: n.sublabel,
          kind: n.kind,
          x: Math.round(curX + (colW - w) / 2),
          y: Math.round(curY),
          width: w,
          height: h,
          zoneId: n.zoneId,
          focal: n.focal,
          badge: n.badge,
          status: n.status,
          fields: n.fields,
          methods: n.methods,
          step: n.step,
          shape: n.kind === "decision" ? "diamond" : (shapeOverride ?? "rect"),
        };
        positionedNodes.push(rect);
        rectMap.set(n.id, rect);
        curY += h + gapY;
      }
      curX += colW + gapX;
    }
  } else {
    let curY = padY;
    for (const r of sortedRanks) {
      const group = cols.get(r)!;
      const rowH = Math.max(...group.map(nodeHeightFor), GEOMETRY_RULES.defaultNodeHeight);
      const totalW = group.reduce((s, n) => s + nodeWidthFor(n), 0) + (group.length - 1) * gapX;
      let curX = Math.max(padX, (baseW - totalW) / 2);
      for (const n of group) {
        const w = nodeWidthFor(n);
        const h = nodeHeightFor(n);
        const rect: PositionedRect = {
          id: n.id,
          label: n.label,
          sublabel: n.sublabel,
          kind: n.kind,
          x: Math.round(curX),
          y: Math.round(curY + (rowH - h) / 2),
          width: w,
          height: h,
          zoneId: n.zoneId,
          focal: n.focal,
          badge: n.badge,
          status: n.status,
          fields: n.fields,
          methods: n.methods,
          step: n.step,
          shape: n.kind === "decision" ? "diamond" : (shapeOverride ?? "rect"),
        };
        positionedNodes.push(rect);
        rectMap.set(n.id, rect);
        curX += w + gapX;
      }
      curY += rowH + gapY;
    }
  }

  const zones = computeZoneBounds(doc, positionedNodes);
  const edges = routeAllEdges(doc, rectMap);

  const maxX = Math.max(
    baseW,
    ...positionedNodes.map((n) => n.x + n.width + 60),
    ...zones.map((z) => z.x + z.width + 40),
  );
  const maxY = Math.max(
    baseH,
    ...positionedNodes.map((n) => n.y + n.height + 60),
    ...zones.map((z) => z.y + z.height + 40),
  );

  return {
    width: Math.round(maxX),
    height: Math.round(maxY),
    nodes: positionedNodes,
    zones,
    edges,
    customSvg: "",
    blockRegistry: buildBlockRegistry(
      doc,
      Math.round(maxX),
      Math.round(maxY),
      positionedNodes,
      edges,
    ),
  };
}

function layoutSequence(
  doc: DiagramDocument,
  baseW: number,
  baseH: number,
  tokens: DesignTokens,
  typo: TypographyTokens,
): LayoutResult {
  const actors =
    doc.nodes.length > 0 ? doc.nodes : [{ id: "a", label: "Client", kind: "user" as const }];
  const padX = 70;
  const actorW = 136;
  const actorH = 44;
  const spacing = Math.max(170, Math.floor((baseW - padX * 2) / Math.max(1, actors.length)));
  const msgGap = 54;
  const topY = 48;
  const totalH = Math.max(baseH, topY + actorH + 60 + doc.edges.length * msgGap + 50);
  const totalW = Math.max(baseW, padX * 2 + actors.length * spacing);

  const nodes: PositionedRect[] = [];
  const actorCenterX = new Map<string, number>();

  actors.forEach((a, i) => {
    const x = padX + i * spacing;
    const rect: PositionedRect = {
      id: a.id,
      label: a.label,
      sublabel: a.sublabel,
      kind: a.kind,
      x,
      y: topY,
      width: actorW,
      height: actorH,
      focal: a.focal,
      step: a.step,
      shape: "rect",
    };
    nodes.push(rect);
    actorCenterX.set(a.id, x + actorW / 2);
  });

  const parts: string[] = [];
  actors.forEach((a) => {
    const cx = actorCenterX.get(a.id)!;
    parts.push(
      `<line x1="${cx}" y1="${topY + actorH}" x2="${cx}" y2="${totalH - 36}" stroke="${tokens.ruleSolid}" stroke-width="1.2" stroke-dasharray="5,4"/>`,
    );
  });

  doc.edges.forEach((e, idx) => {
    const x1 = actorCenterX.get(e.from);
    const x2 = actorCenterX.get(e.to);
    if (x1 === undefined || x2 === undefined) return;
    const y = topY + actorH + 46 + idx * msgGap;
    const stroke =
      e.role === "accent" ? tokens.accent : e.role === "link" ? tokens.link : tokens.muted;
    const marker =
      e.role === "accent" ? "dd-arrow-accent" : e.role === "link" ? "dd-arrow-link" : "dd-arrow";
    const dash = e.style === "dashed" ? ' stroke-dasharray="5,4"' : "";

    if (x1 === x2) {
      // Self-call orthogonal loop
      const d = `M ${x1} ${y} L ${x1 + 42} ${y} L ${x1 + 42} ${y + 22} L ${x1} ${y + 22}`;
      parts.push(
        `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="1.5"${dash} marker-end="url(#${marker})"/>`,
      );
      if (e.label) {
        parts.push(
          `<text x="${x1 + 48}" y="${y + 14}" font-family="${escapeXml(typo.monoFont)}" font-size="9" fill="${stroke}">${escapeXml(e.label)}</text>`,
        );
      }
    } else {
      const dir = x2 > x1 ? 1 : -1;
      parts.push(
        `<line x1="${x1}" y1="${y}" x2="${x2 - dir * 4}" y2="${y}" stroke="${stroke}" stroke-width="1.5"${dash} marker-end="url(#${marker})"/>`,
      );
      if (e.label) {
        const mx = (x1 + x2) / 2;
        const lw = Math.min(200, estimateTextWidth(e.label, 9, true) + 12);
        parts.push(
          `<rect x="${mx - lw / 2}" y="${y - 22}" width="${lw}" height="14" rx="3" fill="${tokens.paper}"/>`,
        );
        parts.push(
          `<text x="${mx}" y="${y - 12}" text-anchor="middle" font-family="${escapeXml(typo.monoFont)}" font-size="9" fill="${stroke}">${escapeXml(e.label)}</text>`,
        );
      }
    }
  });

  return {
    width: totalW,
    height: totalH,
    nodes,
    zones: [],
    edges: [],
    customSvg: parts.join("\n"),
    blockRegistry: buildBlockRegistry(doc, totalW, totalH, nodes, []),
  };
}

function layoutLayersMedallion(
  doc: DiagramDocument,
  baseW: number,
  baseH: number,
  tokens: DesignTokens,
  typo: TypographyTokens,
): LayoutResult {
  const layers =
    doc.nodes.length > 0 ? doc.nodes : [{ id: "l1", label: "Layer 1", kind: "service" as const }];
  const padX = 72;
  const padY = 48;
  const layerW = baseW - padX * 2;
  const layerH = Math.max(
    66,
    Math.min(92, Math.floor((baseH - padY * 2 - (layers.length - 1) * 18) / layers.length)),
  );
  const totalH = Math.max(baseH, padY * 2 + layers.length * (layerH + 18));

  const nodes: PositionedRect[] = [];
  const customParts: string[] = [];

  layers.forEach((l, i) => {
    const y = padY + i * (layerH + 18);
    const rect: PositionedRect = {
      id: l.id,
      label: l.label,
      sublabel: l.sublabel,
      kind: l.kind,
      x: padX,
      y,
      width: layerW,
      height: layerH,
      focal: l.focal,
      badge: l.badge ?? `TIER ${i + 1}`,
      status: l.status,
      step: l.step ?? i + 1,
      shape: "rect",
    };
    nodes.push(rect);
    if (i < layers.length - 1) {
      const cx = padX + layerW / 2;
      customParts.push(
        `<line x1="${cx}" y1="${y + layerH}" x2="${cx}" y2="${y + layerH + 16}" stroke="${tokens.muted}" stroke-width="1.5" marker-end="url(#dd-arrow)"/>`,
      );
    }
  });

  if (doc.type === "requirement-traceability") {
    customParts.push(
      `<text x="${padX}" y="${padY - 12}" font-family="${escapeXml(typo.monoFont)}" font-size="9" fill="${tokens.soft}">TRACEABILITY TIERS</text>`,
    );
  }

  return {
    width: baseW,
    height: totalH,
    nodes,
    zones: [],
    edges: [],
    customSvg: customParts.join("\n"),
    blockRegistry: buildBlockRegistry(doc, baseW, totalH, nodes, []),
  };
}

function layoutCartesianChart(
  doc: DiagramDocument,
  baseW: number,
  baseH: number,
  tokens: DesignTokens,
  typo: TypographyTokens,
): LayoutResult {
  const padL = 86;
  const padR = 54;
  const padT = 52;
  const padB = 64;
  const plotW = baseW - padL - padR;
  const plotH = baseH - padT - padB;
  const parts: string[] = [];
  const customBounds: CustomGeometryItem[] = [];

  if (doc.type === "quadrant" || doc.type === "wardley") {
    const midX = padL + plotW / 2;
    const midY = padT + plotH / 2;
    parts.push(
      `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" rx="6" fill="${tokens.paper2}" stroke="${tokens.ruleSolid}" stroke-width="1"/>`,
    );
    parts.push(
      `<line x1="${midX}" y1="${padT}" x2="${midX}" y2="${padT + plotH}" stroke="${tokens.ruleSolid}" stroke-dasharray="4,4"/>`,
    );
    parts.push(
      `<line x1="${padL}" y1="${midY}" x2="${padL + plotW}" y2="${midY}" stroke="${tokens.ruleSolid}" stroke-dasharray="4,4"/>`,
    );

    const axes =
      doc.quadrantAxes ??
      (doc.type === "wardley"
        ? { xLow: "Genesis", xHigh: "Commodity", yLow: "Invisible", yHigh: "Visible Value" }
        : { xLow: "Low Effort", xHigh: "High Effort", yLow: "Low Impact", yHigh: "High Impact" });

    parts.push(
      `<text x="${padL + 10}" y="${padT + 18}" font-family="${escapeXml(typo.monoFont)}" font-size="9" fill="${tokens.soft}">${escapeXml(axes.yHigh.toUpperCase())}</text>`,
    );
    parts.push(
      `<text x="${padL + plotW - 10}" y="${padT + plotH - 10}" text-anchor="end" font-family="${escapeXml(typo.monoFont)}" font-size="9" fill="${tokens.soft}">${escapeXml(axes.xHigh.toUpperCase())}</text>`,
    );
    parts.push(
      `<text x="${padL + 10}" y="${padT + plotH - 10}" font-family="${escapeXml(typo.monoFont)}" font-size="9" fill="${tokens.soft}">${escapeXml(axes.xLow.toUpperCase())} / ${escapeXml(axes.yLow.toUpperCase())}</text>`,
    );

    doc.nodes.forEach((n, i) => {
      const rawX =
        typeof n.x === "number" ? (n.x > 1 ? n.x / 100 : n.x) : 0.2 + ((i * 0.23) % 0.65);
      const rawY =
        typeof n.y === "number" ? (n.y > 1 ? n.y / 100 : n.y) : 0.25 + ((i * 0.19) % 0.55);
      const nx = Math.max(0.08, Math.min(0.92, rawX));
      const ny = Math.max(0.08, Math.min(0.92, rawY));
      const cx = Math.round(padL + nx * plotW);
      const cy = Math.round(padT + (1 - ny) * plotH);
      const col = n.focal ? tokens.accent : tokens.link;
      parts.push(
        `<circle cx="${cx}" cy="${cy}" r="${n.focal ? 8 : 6}" fill="${col}" stroke="${tokens.paper}" stroke-width="2"/>`,
      );
      parts.push(
        `<text x="${cx + 12}" y="${cy + 4}" font-family="${escapeXml(typo.bodyFont)}" font-size="11" font-weight="600" fill="${tokens.ink}">${escapeXml(truncateText(n.label, 24))}</text>`,
      );
    });
  } else {
    // Bar, Waterfall, Line, Scatter
    parts.push(
      `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="${tokens.ruleSolid}" stroke-width="1.2"/>`,
    );
    parts.push(
      `<line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT + plotH}" stroke="${tokens.ruleSolid}" stroke-width="1.2"/>`,
    );

    const series: DiagramDocument["series"] =
      doc.series.length > 0
        ? doc.series
        : [
            {
              name: "Metric",
              focal: true,
              values: doc.nodes.map((n, i) => ({ label: n.label, value: n.value ?? (i + 1) * 20 })),
            },
          ];

    const allVals =
      doc.type === "waterfall"
        ? (() => {
            let r = 0;
            return (series[0]?.values ?? []).map((v) => {
              r += v.value;
              return r;
            });
          })()
        : series.flatMap((s) => s.values.map((v) => v.value));
    const maxVal = Math.max(10, ...allVals, 1);
    const minVal = Math.min(0, ...allVals);
    const span = Math.max(1, maxVal - minVal);

    for (let g = 1; g <= 4; g++) {
      const gy = padT + (plotH * g) / 4;
      parts.push(
        `<line x1="${padL}" y1="${gy}" x2="${padL + plotW}" y2="${gy}" stroke="${tokens.rule}" stroke-width="1"/>`,
      );
    }

    const items = series[0]?.values ?? [];
    const slotW = plotW / Math.max(1, items.length);

    if (doc.type === "bar" || doc.type === "waterfall") {
      let running = 0;
      items.forEach((item, i) => {
        const barW = Math.min(64, slotW * 0.56);
        const bx = Math.round(padL + i * slotW + (slotW - barW) / 2);
        const startVal = doc.type === "waterfall" ? running : 0;
        const endVal = doc.type === "waterfall" ? running + item.value : item.value;
        running = endVal;
        const y1 = padT + plotH - ((Math.max(startVal, endVal) - minVal) / span) * plotH;
        const y2 = padT + plotH - ((Math.min(startVal, endVal) - minVal) / span) * plotH;
        const bh = Math.max(4, y2 - y1);
        const fill =
          i === 0 || item.value < 0 ? tokens.accent : tokens.series[i % tokens.series.length];
        const barX = bx;
        const barY = Math.round(y1);
        const barWidth = Math.round(barW);
        const barHeight = Math.round(bh);
        parts.push(
          `<rect x="${barX}" y="${barY}" width="${barWidth}" height="${barHeight}" rx="4" fill="${fill}"/>`,
        );
        customBounds.push({
          id: `bar-${i}`,
          kind: "shape",
          x: barX,
          y: barY,
          width: barWidth,
          height: barHeight,
        });
        const valText = String(item.value);
        const valW = estimateTextWidth(valText, 9, true);
        const valBaseline = barY - 6;
        parts.push(
          `<text x="${bx + barW / 2}" y="${valBaseline}" text-anchor="middle" font-family="${escapeXml(typo.monoFont)}" font-size="9" fill="${tokens.ink}">${item.value}</text>`,
        );
        customBounds.push({
          id: `bar-val-${i}`,
          kind: "label",
          text: valText,
          x: Math.round(bx + barW / 2 - valW / 2),
          y: valBaseline - 10,
          width: valW,
          height: 12,
        });
        const catText = truncateText(item.label, 12);
        const catW = estimateTextWidth(catText, 9, true);
        const catBaseline = padT + plotH + 18;
        parts.push(
          `<text x="${bx + barW / 2}" y="${catBaseline}" text-anchor="middle" font-family="${escapeXml(typo.monoFont)}" font-size="9" fill="${tokens.muted}">${escapeXml(catText)}</text>`,
        );
        customBounds.push({
          id: `bar-cat-${i}`,
          kind: "label",
          text: catText,
          x: Math.round(bx + barW / 2 - catW / 2),
          y: catBaseline - 10,
          width: catW,
          height: 12,
        });
      });
    } else if (doc.type === "scatter") {
      series.forEach((s, si) => {
        const col = s.focal ? tokens.accent : tokens.series[si % tokens.series.length];
        s.values.forEach((v, i) => {
          const cx = Math.round(padL + ((i + 0.5) / Math.max(1, s.values.length)) * plotW);
          const cy = Math.round(padT + plotH - ((v.value - minVal) / span) * plotH);
          const r = Math.max(5, Math.min(18, v.size ?? 6));
          parts.push(
            `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${col}" fill-opacity="0.75" stroke="${tokens.paper}" stroke-width="1.5"/>`,
          );
          parts.push(
            `<text x="${cx}" y="${cy - r - 4}" text-anchor="middle" font-family="${escapeXml(typo.monoFont)}" font-size="8.5" fill="${tokens.muted}">${escapeXml(truncateText(v.label, 10))}</text>`,
          );
        });
      });
    } else {
      // Line / slopegraph / bump / ridgeline
      series.forEach((s, si) => {
        const col = s.focal ? tokens.accent : tokens.series[si % tokens.series.length];
        const pts = s.values.map((v, i) => {
          const x = Math.round(padL + ((i + 0.5) / Math.max(1, s.values.length)) * plotW);
          const y = Math.round(padT + plotH - ((v.value - minVal) / span) * plotH);
          return { x, y, label: v.label, value: v.value };
        });
        if (pts.length > 1) {
          const d = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
          parts.push(`<path d="${d}" fill="none" stroke="${col}" stroke-width="2.2"/>`);
        }
        pts.forEach((p) => {
          parts.push(
            `<circle cx="${p.x}" cy="${p.y}" r="4.5" fill="${col}" stroke="${tokens.paper}" stroke-width="1.5"/>`,
          );
          if (si === 0) {
            const lblText = truncateText(p.label, 12);
            const lblW = estimateTextWidth(lblText, 9, true);
            const lblBaseline = padT + plotH + 18;
            parts.push(
              `<text x="${p.x}" y="${lblBaseline}" text-anchor="middle" font-family="${escapeXml(typo.monoFont)}" font-size="9" fill="${tokens.muted}">${escapeXml(lblText)}</text>`,
            );
            customBounds.push({
              id: `line-lbl-${p.x}`,
              kind: "label",
              text: lblText,
              x: Math.round(p.x - lblW / 2),
              y: lblBaseline - 10,
              width: lblW,
              height: 12,
            });
          }
        });
      });
    }
  }

  return {
    width: baseW,
    height: baseH,
    nodes: [],
    zones: [],
    edges: [],
    customSvg: parts.join("\n"),
    customBounds,
    blockRegistry: buildBlockRegistry(doc, baseW, baseH, [], []),
  };
}

function layoutRadialChart(
  doc: DiagramDocument,
  baseW: number,
  baseH: number,
  tokens: DesignTokens,
  typo: TypographyTokens,
): LayoutResult {
  const cx = Math.round(baseW / 2);
  const cy = Math.round(baseH / 2);
  const radius = Math.min(baseW, baseH) * 0.34;
  const parts: string[] = [];
  const customBounds: CustomGeometryItem[] = [];

  if (doc.type === "loop") {
    const steps =
      doc.nodes.length > 0
        ? doc.nodes
        : [
            { id: "1", label: "Observe", kind: "process" as const },
            { id: "2", label: "Orient", kind: "process" as const },
            { id: "3", label: "Decide", kind: "decision" as const },
            { id: "4", label: "Act", kind: "service" as const },
          ];
    parts.push(
      `<circle cx="${cx}" cy="${cy}" r="${Math.round(radius * 0.42)}" fill="${tokens.accentTint}" stroke="${tokens.accent}" stroke-width="1.5"/>`,
    );
    parts.push(
      `<text x="${cx}" y="${cy + 4}" text-anchor="middle" font-family="${escapeXml(typo.bodyFont)}" font-size="12" font-weight="600" fill="${tokens.ink}">${escapeXml(truncateText(doc.title, 18))}</text>`,
    );

    const nodes: PositionedRect[] = [];
    steps.forEach((s, i) => {
      const angle = (i / steps.length) * Math.PI * 2 - Math.PI / 2;
      const nx = Math.round(cx + Math.cos(angle) * radius - 75);
      const ny = Math.round(cy + Math.sin(angle) * radius - 26);
      nodes.push({
        id: s.id,
        label: s.label,
        sublabel: s.sublabel,
        kind: s.kind,
        x: nx,
        y: ny,
        width: 150,
        height: 52,
        focal: s.focal,
        step: i + 1,
        shape: "pill",
      });
      const nextAngle = ((i + 1) / steps.length) * Math.PI * 2 - Math.PI / 2;
      const a1 = angle + 0.25;
      const a2 = nextAngle - 0.25;
      const x1 = Math.round(cx + Math.cos(a1) * radius);
      const y1 = Math.round(cy + Math.sin(a1) * radius);
      const x2 = Math.round(cx + Math.cos(a2) * radius);
      const y2 = Math.round(cy + Math.sin(a2) * radius);
      parts.push(
        `<path d="M ${x1} ${y1} A ${Math.round(radius)} ${Math.round(radius)} 0 0 1 ${x2} ${y2}" fill="none" stroke="${tokens.accent}" stroke-width="1.6" marker-end="url(#dd-arrow-accent)"/>`,
      );
    });

    return {
      width: baseW,
      height: baseH,
      nodes,
      zones: [],
      edges: [],
      customSvg: parts.join("\n"),
      blockRegistry: buildBlockRegistry(doc, baseW, baseH, nodes, []),
    };
  }

  // Radar & Polar
  const cats =
    doc.categories.length >= 3
      ? doc.categories
      : ["Latency", "Reliability", "Cost", "DX", "Security"];
  for (let ring = 1; ring <= 4; ring++) {
    const r = (radius * ring) / 4;
    parts.push(
      `<circle cx="${cx}" cy="${cy}" r="${Math.round(r)}" fill="none" stroke="${tokens.rule}" stroke-width="1"/>`,
    );
  }
  cats.forEach((c, i) => {
    const ang = (i / cats.length) * Math.PI * 2 - Math.PI / 2;
    const x2 = Math.round(cx + Math.cos(ang) * radius);
    const y2 = Math.round(cy + Math.sin(ang) * radius);
    const lx = Math.round(cx + Math.cos(ang) * (radius + 22));
    const ly = Math.round(cy + Math.sin(ang) * (radius + 22));
    const catW = estimateTextWidth(c, 9.5, true);
    parts.push(
      `<line x1="${cx}" y1="${cy}" x2="${x2}" y2="${y2}" stroke="${tokens.ruleSolid}" stroke-width="1"/>`,
    );
    parts.push(
      `<text x="${lx}" y="${ly + 4}" text-anchor="middle" font-family="${escapeXml(typo.monoFont)}" font-size="9.5" fill="${tokens.muted}">${escapeXml(c)}</text>`,
    );
    customBounds.push({
      id: `radial-cat-${i}`,
      kind: "label",
      text: c,
      x: Math.round(lx - catW / 2),
      y: ly - 6,
      width: catW,
      height: 12,
    });
  });

  const series =
    doc.series.length > 0
      ? doc.series
      : [
          {
            name: "Score",
            focal: true,
            values: cats.map((label, i) => ({ label, value: 60 + ((i * 13) % 35) })),
          },
        ];

  series.forEach((s, si) => {
    const col = s.focal ? tokens.accent : tokens.series[si % tokens.series.length];
    const pts = cats.map((cat, i) => {
      const val = s.values[i]?.value ?? 50;
      const ratio = Math.max(0.1, Math.min(1, val / 100));
      const ang = (i / cats.length) * Math.PI * 2 - Math.PI / 2;
      return {
        x: Math.round(cx + Math.cos(ang) * radius * ratio),
        y: Math.round(cy + Math.sin(ang) * radius * ratio),
      };
    });
    if (doc.type === "polar") {
      pts.forEach((p) => {
        parts.push(
          `<line x1="${cx}" y1="${cy}" x2="${p.x}" y2="${p.y}" stroke="${col}" stroke-width="3"/>`,
        );
        parts.push(`<circle cx="${p.x}" cy="${p.y}" r="5" fill="${col}"/>`);
      });
    } else {
      const poly = pts.map((p) => `${p.x},${p.y}`).join(" ");
      parts.push(
        `<polygon points="${poly}" fill="${col}" fill-opacity="0.18" stroke="${col}" stroke-width="2"/>`,
      );
    }
  });

  return {
    width: baseW,
    height: baseH,
    nodes: [],
    zones: [],
    edges: [],
    customSvg: parts.join("\n"),
    customBounds,
    blockRegistry: buildBlockRegistry(doc, baseW, baseH, [], []),
  };
}

function layoutMatrixGrid(
  doc: DiagramDocument,
  baseW: number,
  baseH: number,
  tokens: DesignTokens,
  typo: TypographyTokens,
): LayoutResult {
  const parts: string[] = [];
  const customBounds: CustomGeometryItem[] = [];
  if (doc.type === "unit-grid") {
    const total = 100;
    const focalCount = Math.max(0, Math.min(100, doc.nodes[0]?.value ?? 68));
    const cellSize = 32;
    const gap = 6;
    const gridW = 10 * cellSize + 9 * gap;
    const startX = Math.round((baseW - gridW) / 2);
    const startY = 80;
    for (let i = 0; i < total; i++) {
      const r = Math.floor(i / 10);
      const c = i % 10;
      const x = startX + c * (cellSize + gap);
      const y = startY + r * (cellSize + gap);
      const active = i < focalCount;
      parts.push(
        `<rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="4" fill="${active ? tokens.accent : tokens.paper2}" stroke="${tokens.rule}" stroke-width="1"/>`,
      );
    }
    parts.push(
      `<text x="${baseW / 2}" y="${startY + 10 * (cellSize + gap) + 28}" text-anchor="middle" font-family="${escapeXml(typo.monoFont)}" font-size="11" fill="${tokens.ink}">${focalCount}% (${focalCount}/100 units)</text>`,
    );
  } else if (doc.type === "treemap") {
    const items =
      doc.nodes.length > 0
        ? doc.nodes
        : [
            { id: "a", label: "Core Engine", value: 45, kind: "service" as const, focal: true },
            { id: "b", label: "UI Shell", value: 25, kind: "service" as const },
            { id: "c", label: "Validators", value: 18, kind: "service" as const },
            { id: "d", label: "Exporters", value: 12, kind: "service" as const },
          ];
    const pad = 56;
    const areaW = baseW - pad * 2;
    const areaH = baseH - pad * 2;
    const totalVal = items.reduce((s, n) => s + Math.max(1, n.value ?? 10), 0);
    let curX = pad;
    items.forEach((n, idx) => {
      const ratio = Math.max(1, n.value ?? 10) / totalVal;
      const remaining = pad + areaW - curX;
      if (remaining < 12) return;
      const w =
        idx === items.length - 1
          ? remaining
          : Math.min(remaining, Math.max(40, Math.round(areaW * ratio)));
      const fill = n.focal ? tokens.accentTint : tokens.paper2;
      const stroke = n.focal ? tokens.accent : tokens.ruleSolid;
      const tileId = `treemap-tile-${idx}`;
      parts.push(
        `<rect x="${curX}" y="${pad}" width="${w - 4}" height="${areaH}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>`,
      );
      customBounds.push({
        id: tileId,
        kind: "shape",
        x: curX,
        y: pad,
        width: w - 4,
        height: areaH,
      });
      const tLabel = truncateText(n.label, 18);
      const tW = estimateTextWidth(tLabel, 12, false);
      parts.push(
        `<text x="${curX + 12}" y="${pad + 24}" font-family="${escapeXml(typo.bodyFont)}" font-size="12" font-weight="600" fill="${tokens.ink}">${escapeXml(tLabel)}</text>`,
      );
      customBounds.push({
        id: `treemap-lbl-${idx}`,
        kind: "label",
        text: tLabel,
        x: curX + 12,
        y: pad + 14,
        width: tW,
        height: 14,
        containerId: tileId,
      });
      parts.push(
        `<text x="${curX + 12}" y="${pad + 42}" font-family="${escapeXml(typo.monoFont)}" font-size="9.5" fill="${tokens.soft}">${Math.round(ratio * 100)}%</text>`,
      );
      curX += w;
    });
  } else {
    // Heatmap & DP Security Matrix
    const matrix = doc.matrix ?? {
      rows: ["Analyst", "Engineer", "Admin", "Service"],
      cols: ["Bronze", "Silver", "Gold", "Audit Log"],
      cells: [
        ["R", "R", "R", "—"],
        ["R/W", "R/W", "R", "R"],
        ["R/W", "R/W", "R/W", "R/W"],
        ["W", "R/W", "R", "W"],
      ],
    };
    const padX = 140;
    const padY = 80;
    const cellW = Math.max(76, Math.floor((baseW - padX - 60) / Math.max(1, matrix.cols.length)));
    const cellH = 44;

    matrix.cols.forEach((col, c) => {
      const colCx = padX + c * cellW + cellW / 2;
      const colW = estimateTextWidth(col, 10, true);
      parts.push(
        `<text x="${colCx}" y="${padY - 14}" text-anchor="middle" font-family="${escapeXml(typo.monoFont)}" font-size="10" font-weight="600" fill="${tokens.ink}">${escapeXml(col)}</text>`,
      );
      customBounds.push({
        id: `matrix-col-${c}`,
        kind: "label",
        text: col,
        x: Math.round(colCx - colW / 2),
        y: padY - 24,
        width: colW,
        height: 12,
      });
    });
    matrix.rows.forEach((row, r) => {
      const y = padY + r * cellH;
      const rowW = estimateTextWidth(row, 11, false);
      parts.push(
        `<text x="${padX - 14}" y="${y + cellH / 2 + 4}" text-anchor="end" font-family="${escapeXml(typo.bodyFont)}" font-size="11" font-weight="600" fill="${tokens.ink}">${escapeXml(row)}</text>`,
      );
      customBounds.push({
        id: `matrix-row-${r}`,
        kind: "label",
        text: row,
        x: Math.round(padX - 14 - rowW),
        y: Math.round(y + cellH / 2 - 6),
        width: rowW,
        height: 12,
      });
      matrix.cols.forEach((_, c) => {
        const val = matrix.cells[r]?.[c] ?? "";
        const x = padX + c * cellW;
        const isNum = typeof val === "number";
        const strong = isNum ? val > 60 : String(val).includes("W");
        const cellId = `matrix-cell-${r}-${c}`;
        parts.push(
          `<rect x="${x + 2}" y="${y + 2}" width="${cellW - 4}" height="${cellH - 4}" rx="4" fill="${strong ? tokens.accentTint : tokens.paper2}" stroke="${strong ? tokens.accent : tokens.rule}" stroke-width="1"/>`,
        );
        customBounds.push({
          id: cellId,
          kind: "shape",
          x: x + 2,
          y: y + 2,
          width: cellW - 4,
          height: cellH - 4,
        });
        const cellText = String(val);
        const cellTextW = estimateTextWidth(cellText, 10, true);
        parts.push(
          `<text x="${x + cellW / 2}" y="${y + cellH / 2 + 4}" text-anchor="middle" font-family="${escapeXml(typo.monoFont)}" font-size="10" fill="${strong ? tokens.accent : tokens.muted}">${escapeXml(cellText)}</text>`,
        );
        customBounds.push({
          id: `matrix-cell-lbl-${r}-${c}`,
          kind: "label",
          text: cellText,
          x: Math.round(x + cellW / 2 - cellTextW / 2),
          y: Math.round(y + cellH / 2 - 6),
          width: cellTextW,
          height: 12,
          containerId: cellId,
        });
      });
    });
  }

  return {
    width: baseW,
    height: baseH,
    nodes: [],
    zones: [],
    edges: [],
    customSvg: parts.join("\n"),
    customBounds,
    blockRegistry: buildBlockRegistry(doc, baseW, baseH, [], []),
  };
}

function layoutPacketBitfield(
  doc: DiagramDocument,
  baseW: number,
  baseH: number,
  tokens: DesignTokens,
  typo: TypographyTokens,
): LayoutResult {
  const fields =
    doc.packetFields.length > 0
      ? doc.packetFields
      : [
          { name: "Version", bits: 4 },
          { name: "IHL", bits: 4 },
          { name: "Type of Service", bits: 8 },
          { name: "Total Length", bits: 16, focal: true },
          { name: "Identification", bits: 16 },
          { name: "Flags", bits: 3 },
          { name: "Fragment Offset", bits: 13 },
        ];
  const bitsPerRow = 32;
  const padX = 64;
  const padY = 64;
  const rowW = baseW - padX * 2;
  const bitW = rowW / bitsPerRow;
  const rowH = 54;
  const parts: string[] = [];
  const customBounds: CustomGeometryItem[] = [];

  for (let b = 0; b <= bitsPerRow; b += 4) {
    const bx = padX + b * bitW;
    parts.push(
      `<text x="${bx}" y="${padY - 12}" text-anchor="middle" font-family="${escapeXml(typo.monoFont)}" font-size="8.5" fill="${tokens.soft}">${b}</text>`,
    );
  }

  let bitCursor = 0;
  let row = 0;
  for (const f of fields) {
    let remaining = f.bits;
    while (remaining > 0) {
      const avail = bitsPerRow - bitCursor;
      const take = Math.min(remaining, avail);
      const x = padX + bitCursor * bitW;
      const y = padY + row * (rowH + 12);
      const w = take * bitW;
      const fieldId = `pkt-${row}-${bitCursor}`;
      parts.push(
        `<rect x="${x}" y="${y}" width="${w}" height="${rowH}" fill="${f.focal ? tokens.accentTint : tokens.paper2}" stroke="${f.focal ? tokens.accent : tokens.ruleSolid}" stroke-width="1.2"/>`,
      );
      customBounds.push({
        id: fieldId,
        kind: "shape",
        x: Math.round(x),
        y,
        width: Math.round(w),
        height: rowH,
      });
      const fieldText = truncateText(f.name, Math.max(4, Math.floor(w / 7)));
      const fieldTextW = estimateTextWidth(fieldText, 11, false);
      parts.push(
        `<text x="${x + w / 2}" y="${y + 24}" text-anchor="middle" font-family="${escapeXml(typo.bodyFont)}" font-size="11" font-weight="600" fill="${tokens.ink}">${escapeXml(fieldText)}</text>`,
      );
      customBounds.push({
        id: `pkt-lbl-${row}-${bitCursor}`,
        kind: "label",
        text: fieldText,
        x: Math.round(x + w / 2 - fieldTextW / 2),
        y: y + 14,
        width: fieldTextW,
        height: 12,
        containerId: fieldId,
      });
      parts.push(
        `<text x="${x + w / 2}" y="${y + 40}" text-anchor="middle" font-family="${escapeXml(typo.monoFont)}" font-size="8.5" fill="${tokens.soft}">${take}b</text>`,
      );
      bitCursor += take;
      remaining -= take;
      if (bitCursor >= bitsPerRow) {
        bitCursor = 0;
        row++;
      }
    }
  }

  const totalH = Math.max(baseH, padY + (row + 1) * (rowH + 12) + 40);
  return {
    width: baseW,
    height: totalH,
    nodes: [],
    zones: [],
    edges: [],
    customSvg: parts.join("\n"),
    customBounds,
    blockRegistry: buildBlockRegistry(doc, baseW, totalH, [], []),
  };
}

function layoutVennPyramid(
  doc: DiagramDocument,
  baseW: number,
  baseH: number,
  tokens: DesignTokens,
  typo: TypographyTokens,
): LayoutResult {
  const parts: string[] = [];
  const items =
    doc.nodes.length > 0
      ? doc.nodes
      : [
          { id: "1", label: "Set A", kind: "service" as const, focal: true },
          { id: "2", label: "Set B", kind: "service" as const },
          { id: "3", label: "Set C", kind: "service" as const },
        ];

  if (doc.type === "venn") {
    const cx = baseW / 2;
    const cy = baseH / 2 + 10;
    const r = 120;
    const offsets =
      items.length <= 2
        ? [
            { dx: -68, dy: 0 },
            { dx: 68, dy: 0 },
          ]
        : [
            { dx: -62, dy: -32 },
            { dx: 62, dy: -32 },
            { dx: 0, dy: 64 },
          ];
    items.slice(0, 3).forEach((item, i) => {
      const off = offsets[i];
      const col = item.focal ? tokens.accent : tokens.series[i % tokens.series.length];
      parts.push(
        `<circle cx="${cx + off.dx}" cy="${cy + off.dy}" r="${r}" fill="${col}" fill-opacity="0.16" stroke="${col}" stroke-width="1.8"/>`,
      );
      parts.push(
        `<text x="${cx + off.dx * 1.35}" y="${cy + off.dy * 1.35}" text-anchor="middle" font-family="${escapeXml(typo.bodyFont)}" font-size="13" font-weight="600" fill="${tokens.ink}">${escapeXml(item.label)}</text>`,
      );
    });
  } else {
    // Pyramid / Funnel
    const isFunnel = doc.variant === "funnel";
    const count = Math.min(6, items.length);
    const padY = 56;
    const tierH = Math.floor((baseH - padY * 2) / Math.max(1, count));
    const maxW = baseW * 0.62;
    items.slice(0, count).forEach((item, i) => {
      const ratio = isFunnel ? 1 - i * 0.14 : 0.35 + (i / Math.max(1, count - 1)) * 0.65;
      const w = Math.round(maxW * ratio);
      const x = Math.round((baseW - w) / 2);
      const y = padY + i * tierH;
      const fill = item.focal ? tokens.accentTint : tokens.paper2;
      const stroke = item.focal ? tokens.accent : tokens.ruleSolid;
      parts.push(
        `<rect x="${x}" y="${y + 4}" width="${w}" height="${tierH - 8}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>`,
      );
      parts.push(
        `<text x="${baseW / 2}" y="${y + tierH / 2 + 4}" text-anchor="middle" font-family="${escapeXml(typo.bodyFont)}" font-size="12" font-weight="600" fill="${tokens.ink}">${escapeXml(item.label)}</text>`,
      );
    });
  }

  return {
    width: baseW,
    height: baseH,
    nodes: [],
    zones: [],
    edges: [],
    customSvg: parts.join("\n"),
    blockRegistry: buildBlockRegistry(doc, baseW, baseH, [], []),
  };
}

function layoutSankey(
  doc: DiagramDocument,
  baseW: number,
  baseH: number,
  tokens: DesignTokens,
  typo: TypographyTokens,
): LayoutResult {
  const graph = layoutGraphFamily(doc, baseW, baseH, true);
  const parts: string[] = [];
  const rectMap = new Map(graph.nodes.map((n) => [n.id, n]));
  doc.edges.forEach((e, i) => {
    const a = rectMap.get(e.from);
    const b = rectMap.get(e.to);
    if (!a || !b) return;
    const x1 = a.x + a.width;
    const y1 = a.y + a.height / 2;
    const x2 = b.x;
    const y2 = b.y + b.height / 2;
    const mx = (x1 + x2) / 2;
    const sw = Math.max(4, Math.min(28, (e.value ?? 20) / 3));
    const col = e.role === "accent" ? tokens.accent : tokens.series[i % tokens.series.length];
    parts.push(
      `<path d="M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}" fill="none" stroke="${col}" stroke-opacity="0.42" stroke-width="${sw}"/>`,
    );
    if (e.label) {
      parts.push(
        `<text x="${mx}" y="${(y1 + y2) / 2 - 4}" text-anchor="middle" font-family="${escapeXml(typo.monoFont)}" font-size="8.5" fill="${tokens.ink}">${escapeXml(e.label)}</text>`,
      );
    }
  });
  return {
    ...graph,
    edges: [],
    customSvg: parts.join("\n"),
  };
}

function layoutAxonometric(
  doc: DiagramDocument,
  baseW: number,
  baseH: number,
  tokens: DesignTokens,
  typo: TypographyTokens,
): LayoutResult {
  const items =
    doc.nodes.length > 0
      ? doc.nodes
      : [
          { id: "1", label: "Application Tier", kind: "service" as const, focal: true },
          { id: "2", label: "API Mesh", kind: "api" as const },
          { id: "3", label: "Storage Engine", kind: "database" as const },
        ];
  const cx = baseW / 2;
  const parts: string[] = [];
  const count = Math.min(6, items.length);
  const stepY = Math.min(82, Math.floor((baseH - 120) / Math.max(1, count)));

  items.slice(0, count).forEach((item, i) => {
    const cy = 110 + i * stepY;
    const rx = 160;
    const ry = 42;
    const topPts = `${cx},${cy - ry} ${cx + rx},${cy} ${cx},${cy + ry} ${cx - rx},${cy}`;
    const fill = item.focal ? tokens.accentTint : tokens.paper2;
    const stroke = item.focal ? tokens.accent : tokens.ruleSolid;
    parts.push(
      `<polygon points="${topPts}" fill="${fill}" stroke="${stroke}" stroke-width="1.4"/>`,
    );
    parts.push(
      `<text x="${cx + rx + 24}" y="${cy + 4}" font-family="${escapeXml(typo.bodyFont)}" font-size="12" font-weight="600" fill="${tokens.ink}">${escapeXml(item.label)}</text>`,
    );
  });

  return {
    width: baseW,
    height: baseH,
    nodes: [],
    zones: [],
    edges: [],
    customSvg: parts.join("\n"),
    blockRegistry: buildBlockRegistry(doc, baseW, baseH, [], []),
  };
}

export function computeDiagramLayout(
  doc: DiagramDocument,
  profile: DesignProfile,
  tokens: DesignTokens,
  typo: TypographyTokens,
): LayoutResult {
  const meta = getDiagramType(doc.type);
  const { width, height } = SIZE_DIMENSIONS[profile.sizePreset];

  switch (meta.layoutFamily) {
    case "sequence":
      return layoutSequence(doc, width, height, tokens, typo);
    case "layers-medallion":
      return layoutLayersMedallion(doc, width, height, tokens, typo);
    case "cartesian-chart":
      return layoutCartesianChart(doc, width, height, tokens, typo);
    case "radial-chart":
      return layoutRadialChart(doc, width, height, tokens, typo);
    case "matrix-grid":
      return layoutMatrixGrid(doc, width, height, tokens, typo);
    case "packet-bitfield":
      return layoutPacketBitfield(doc, width, height, tokens, typo);
    case "venn-pyramid":
      return layoutVennPyramid(doc, width, height, tokens, typo);
    case "sankey-flow":
      return layoutSankey(doc, width, height, tokens, typo);
    case "axonometric":
      return layoutAxonometric(doc, width, height, tokens, typo);
    case "state-machine":
      return layoutGraphFamily(doc, width, height, true, "pill");
    case "flowchart":
    case "hierarchy-tree":
      return layoutGraphFamily(doc, width, height, false);
    case "topology":
    case "delta":
    case "entity-schema":
    case "steps-process":
    case "timeline-gantt":
    case "swimlane-blueprint":
    case "board-map":
    default:
      return layoutGraphFamily(doc, width, height, true);
  }
}

export function buildSampleDocument(typeId: DiagramTypeId): DiagramDocument {
  const meta = getDiagramType(typeId);
  if (typeId === "sequence") {
    return {
      type: "sequence",
      title: "Bearer Token Refresh Flow",
      subtitle: "OAuth2 access + refresh handshake",
      nodes: [
        { id: "client", label: "Web Client", kind: "user" },
        { id: "api", label: "API Gateway", kind: "api", focal: true },
        { id: "auth", label: "Auth Server", kind: "server" },
      ],
      zones: [],
      edges: [
        {
          from: "client",
          to: "api",
          label: "GET /data (expired JWT)",
          role: "link",
          style: "solid",
        },
        { from: "api", to: "client", label: "401 Unauthorized", role: "danger", style: "dashed" },
        { from: "client", to: "auth", label: "POST /oauth/token", role: "accent", style: "solid" },
        { from: "auth", to: "client", label: "200 OK (new JWT)", role: "accent", style: "dashed" },
        { from: "client", to: "api", label: "Retry GET /data", role: "link", style: "solid" },
      ],
      series: [],
      categories: [],
      packetFields: [],
      animation: { mode: "none", stepDurationMs: 480, holdDurationMs: 720 },
    };
  }

  if (typeId === "packet-structure") {
    return {
      type: "packet-structure",
      title: "IPv4 Header Bitfield",
      subtitle: "32-bit aligned wire layout",
      nodes: [],
      zones: [],
      edges: [],
      series: [],
      categories: [],
      packetFields: [
        { name: "Version", bits: 4 },
        { name: "IHL", bits: 4 },
        { name: "DSCP/ECN", bits: 8 },
        { name: "Total Length", bits: 16, focal: true },
        { name: "Identification", bits: 16 },
        { name: "Flags", bits: 3 },
        { name: "Fragment Offset", bits: 13 },
      ],
      animation: { mode: "none", stepDurationMs: 480, holdDurationMs: 720 },
    };
  }

  if (typeId === "db-schema" || typeId === "er" || typeId === "uml-class") {
    return {
      type: typeId,
      title: meta.name + " Example",
      subtitle: meta.description,
      nodes: [
        {
          id: "users",
          label: "Users",
          kind: typeId === "uml-class" ? "class" : "table",
          fields: ["id: uuid PK", "email: text UNIQUE", "role: text"],
          methods: typeId === "uml-class" ? ["authenticate()", "rotateKey()"] : undefined,
        },
        {
          id: "analyses",
          label: "Analyses",
          kind: typeId === "uml-class" ? "class" : "table",
          focal: true,
          fields: ["id: uuid PK", "user_id: uuid FK", "code_hash: text"],
          methods: typeId === "uml-class" ? ["run()", "exportSvg()"] : undefined,
        },
      ],
      zones: [],
      edges: [{ from: "users", to: "analyses", label: "1 : N", role: "accent", style: "solid" }],
      series: [],
      categories: [],
      packetFields: [],
      animation: { mode: "none", stepDurationMs: 480, holdDurationMs: 720 },
    };
  }

  return {
    type: typeId,
    title: `${meta.name} — PyLens Sample`,
    subtitle: meta.description,
    nodes: [
      {
        id: "src",
        label: "Client Input",
        sublabel: "HTTPS / JSON",
        kind: "user",
        zoneId: "edge",
        step: 1,
      },
      {
        id: "core",
        label: "Core Engine",
        sublabel: "Deterministic",
        kind: "api",
        focal: true,
        zoneId: "core",
        step: 2,
      },
      {
        id: "cache",
        label: "Redis Cache",
        sublabel: "Sub-ms TTL",
        kind: "cache",
        zoneId: "core",
        step: 3,
      },
      {
        id: "store",
        label: "Postgres Store",
        sublabel: "Supabase RLS",
        kind: "database",
        zoneId: "data",
        step: 4,
      },
    ],
    zones: [{ id: "core", label: "Application Core", eyebrow: "RUNTIME", accent: true }],
    edges: [
      { from: "src", to: "core", label: "Request", role: "link", style: "solid", step: 1 },
      { from: "core", to: "cache", label: "Lookup", role: "accent", style: "solid", step: 2 },
      { from: "core", to: "store", label: "Persist", role: "default", style: "dashed", step: 3 },
    ],
    series: [
      {
        name: "Baseline",
        focal: true,
        values: [
          { label: "Q1", value: 42 },
          { label: "Q2", value: 68 },
          { label: "Q3", value: 84 },
          { label: "Q4", value: 95 },
        ],
      },
    ],
    categories: ["Latency", "Throughput", "Reliability", "Security", "DX"],
    packetFields: [],
    animation: { mode: "none", stepDurationMs: 480, holdDurationMs: 720 },
  };
}
