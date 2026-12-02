import { GEOMETRY_RULES } from "./tokens.ts";
import type {
  DesignTokens,
  EdgeRole,
  NodeKind,
  PositionedEdge,
  PositionedLabelMask,
  PositionedRect,
  PositionedZone,
  TypographyTokens,
} from "./types.ts";

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function estimateTextWidth(text: string, fontSize = 12, isMono = false): number {
  const factor = isMono ? 0.62 : 0.56;
  return Math.max(16, Math.ceil(text.length * fontSize * factor));
}

export function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  if (maxChars <= 3) return text.slice(0, maxChars);
  return `${text.slice(0, maxChars - 1)}…`;
}

/**
 * Clean 16x16 inline SVG semantic icons (stroke-only, inherits current color).
 */
export function renderSemanticIcon(kind: NodeKind, x: number, y: number, color: string): string {
  const gStart = `<g transform="translate(${x},${y})" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">`;
  switch (kind) {
    case "database":
    case "storage":
    case "table":
      return `${gStart}<ellipse cx="8" cy="3.5" rx="5.5" ry="2"/><path d="M2.5 3.5v9c0 1.1 2.46 2 5.5 2s5.5-.9 5.5-2v-9"/><path d="M2.5 8c0 1.1 2.46 2 5.5 2s5.5-.9 5.5-2"/></g>`;
    case "user":
    case "actor":
      return `${gStart}<circle cx="8" cy="5" r="2.8"/><path d="M2.5 14c0-2.6 2.46-4.5 5.5-4.5s5.5 1.9 5.5 4.5"/></g>`;
    case "server":
      return `${gStart}<rect x="2" y="2" width="12" height="5" rx="1"/><rect x="2" y="9" width="12" height="5" rx="1"/><circle cx="4.5" cy="4.5" r="0.6" fill="${color}"/><circle cx="4.5" cy="11.5" r="0.6" fill="${color}"/></g>`;
    case "api":
      return `${gStart}<polyline points="5 4 1.5 8 5 12"/><polyline points="11 4 14.5 8 11 12"/><line x1="9.5" y1="3" x2="6.5" y2="13"/></g>`;
    case "external":
      return `${gStart}<circle cx="8" cy="8" r="5.8"/><path d="M2.4 8h11.2"/><path d="M8 2.2c1.8 1.9 2.5 3.8 2.5 5.8s-.7 3.9-2.5 5.8c-1.8-1.9-2.5-3.8-2.5-5.8s.7-3.9 2.5-5.8z"/></g>`;
    case "queue":
      return `${gStart}<rect x="2" y="3.5" width="12" height="9" rx="1.5"/><line x1="6" y1="3.5" x2="6" y2="12.5"/><line x1="10" y1="3.5" x2="10" y2="12.5"/></g>`;
    case "cache":
      return `${gStart}<polygon points="9 1.5 3 9 8 9 7 14.5 13 7 8 7 9 1.5"/></g>`;
    case "decision":
      return `${gStart}<polygon points="8 1.5 14.5 8 8 14.5 1.5 8"/></g>`;
    case "class":
      return `${gStart}<rect x="2" y="2" width="12" height="12" rx="1.5"/><line x1="2" y1="6" x2="14" y2="6"/><line x1="2" y1="10" x2="14" y2="10"/></g>`;
    default:
      return `${gStart}<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><circle cx="8" cy="8" r="2"/></g>`;
  }
}

export type EdgeSide = "top" | "right" | "bottom" | "left";

/**
 * Spreads N attach points evenly along an edge with >=12px spacing and >=8px corner clearance.
 */
export function fanAttachPoint(
  rect: PositionedRect,
  side: EdgeSide,
  index: number,
  total: number,
): { x: number; y: number } {
  const safeTotal = Math.max(1, total);
  const k = Math.min(safeTotal, Math.max(1, index + 1));
  const clearance = GEOMETRY_RULES.minCornerPortClearance;

  if (side === "top" || side === "bottom") {
    const usable = Math.max(8, rect.width - clearance * 2);
    const x = rect.x + clearance + (usable * k) / (safeTotal + 1);
    const y = side === "top" ? rect.y : rect.y + rect.height;
    return { x: Math.round(x * 10) / 10, y };
  }

  const usable = Math.max(8, rect.height - clearance * 2);
  const y = rect.y + clearance + (usable * k) / (safeTotal + 1);
  const x = side === "left" ? rect.x : rect.x + rect.width;
  return { x, y: Math.round(y * 10) / 10 };
}

/**
 * Converts an orthogonal polyline into an SVG path with rounded quarter-arc corners (r=8 or r=6).
 */
export function computeOrthogonalPath(
  points: Array<{ x: number; y: number }>,
  preferredRadius: number = GEOMETRY_RULES.cornerRadius,
): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }

  const parts: string[] = [`M ${points[0].x} ${points[0].y}`];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];

    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;

    const len1 = Math.hypot(dx1, dy1);
    const len2 = Math.hypot(dx2, dy2);

    if (len1 < 2 || len2 < 2 || Math.abs(dx1 * dy2 - dy1 * dx2) < 0.01) {
      parts.push(`L ${curr.x} ${curr.y}`);
      continue;
    }

    const r = Math.min(preferredRadius, len1 / 2, len2 / 2);
    const ux1 = dx1 / len1;
    const uy1 = dy1 / len1;
    const ux2 = dx2 / len2;
    const uy2 = dy2 / len2;

    const p1x = Math.round((curr.x - ux1 * r) * 10) / 10;
    const p1y = Math.round((curr.y - uy1 * r) * 10) / 10;
    const p2x = Math.round((curr.x + ux2 * r) * 10) / 10;
    const p2y = Math.round((curr.y + uy2 * r) * 10) / 10;

    parts.push(`L ${p1x} ${p1y}`);
    parts.push(`Q ${curr.x} ${curr.y} ${p2x} ${p2y}`);
  }

  const last = points[points.length - 1];
  parts.push(`L ${last.x} ${last.y}`);
  return parts.join(" ");
}

/**
 * Routes an orthogonal connector between two positioned rectangles with perpendicular entry/exit.
 */
export function routeOrthogonalEdge(
  id: string,
  fromRect: PositionedRect,
  toRect: PositionedRect,
  opts: {
    fromIndex?: number;
    fromTotal?: number;
    toIndex?: number;
    toTotal?: number;
    label?: string;
    role?: EdgeRole;
    style?: PositionedEdge["style"];
    bidirectional?: boolean;
    step?: number;
    laneOffset?: number;
  } = {},
): PositionedEdge {
  const fCx = fromRect.x + fromRect.width / 2;
  const fCy = fromRect.y + fromRect.height / 2;
  const tCx = toRect.x + toRect.width / 2;
  const tCy = toRect.y + toRect.height / 2;

  const dx = tCx - fCx;
  const dy = tCy - fCy;

  let fromSide: EdgeSide;
  let toSide: EdgeSide;

  if (Math.abs(dx) >= Math.abs(dy)) {
    fromSide = dx >= 0 ? "right" : "left";
    toSide = dx >= 0 ? "left" : "right";
  } else {
    fromSide = dy >= 0 ? "bottom" : "top";
    toSide = dy >= 0 ? "top" : "bottom";
  }

  const start = fanAttachPoint(fromRect, fromSide, opts.fromIndex ?? 0, opts.fromTotal ?? 1);
  const end = fanAttachPoint(toRect, toSide, opts.toIndex ?? 0, opts.toTotal ?? 1);
  const offset = opts.laneOffset ?? 0;

  let points: Array<{ x: number; y: number }>;

  if (fromSide === "right" || fromSide === "left") {
    if (Math.abs(start.y - end.y) < 1) {
      points = [start, end];
    } else {
      const midX = Math.round(((start.x + end.x) / 2 + offset) * 10) / 10;
      points = [start, { x: midX, y: start.y }, { x: midX, y: end.y }, end];
    }
  } else {
    if (Math.abs(start.x - end.x) < 1) {
      points = [start, end];
    } else {
      const midY = Math.round(((start.y + end.y) / 2 + offset) * 10) / 10;
      points = [start, { x: start.x, y: midY }, { x: end.x, y: midY }, end];
    }
  }

  const pathD = computeOrthogonalPath(points, GEOMETRY_RULES.cornerRadius);
  let labelMask: PositionedLabelMask | undefined;

  if (opts.label) {
    const midPt =
      points.length >= 4
        ? { x: (points[1].x + points[2].x) / 2, y: (points[1].y + points[2].y) / 2 }
        : { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };

    const labelW = Math.min(180, estimateTextWidth(opts.label, 9, true) + 12);
    const labelH = 14;
    // Maintain >= 6px gap above horizontal segments or beside vertical segments
    const isVerticalMid = points.length >= 4 && Math.abs(points[1].x - points[2].x) < 1;
    const rawMaskX = Math.round((start.x + end.x) / 2 - labelW / 2);
    const maskX =
      Math.abs(end.x - start.x) > labelW + 12
        ? Math.max(
            Math.min(start.x, end.x) + 6,
            Math.min(Math.max(start.x, end.x) - labelW - 6, rawMaskX),
          )
        : isVerticalMid
          ? Math.round(midPt.x + 8)
          : rawMaskX;
    const maskY = isVerticalMid
      ? Math.round(midPt.y - labelH / 2)
      : Math.round(midPt.y - labelH - GEOMETRY_RULES.idealLabelConnectorGap);

    labelMask = {
      id: `mask-${id}`,
      text: opts.label,
      x: maskX,
      y: maskY,
      width: labelW,
      height: labelH,
      edgeId: id,
    };
  }

  return {
    id,
    from: fromRect.id,
    to: toRect.id,
    points,
    pathD,
    label: opts.label,
    labelMask,
    role: opts.role ?? "default",
    style: opts.style ?? "solid",
    bidirectional: opts.bidirectional,
    step: opts.step,
  };
}

export function renderDefs(tokens: DesignTokens, dottedPaper: boolean): string {
  const dotPattern = dottedPaper
    ? `<pattern id="dd-dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.9" fill="${tokens.rule}"/></pattern>`
    : "";

  return `<defs>
  ${dotPattern}
  <marker id="dd-arrow" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
    <polygon points="0 0, 8 3, 0 6" fill="${tokens.muted}"/>
  </marker>
  <marker id="dd-arrow-accent" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
    <polygon points="0 0, 8 3, 0 6" fill="${tokens.accent}"/>
  </marker>
  <marker id="dd-arrow-link" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
    <polygon points="0 0, 8 3, 0 6" fill="${tokens.link}"/>
  </marker>
  <marker id="dd-arrow-start" markerWidth="8" markerHeight="6" refX="1" refY="3" orient="auto">
    <polygon points="8 0, 0 3, 8 6" fill="${tokens.muted}"/>
  </marker>
</defs>`;
}

export function renderZoneSvg(
  zone: PositionedZone,
  tokens: DesignTokens,
  typo: TypographyTokens,
): string {
  const stroke = zone.accent ? tokens.accent : tokens.ruleSolid;
  const fill = zone.accent ? tokens.accentTint : tokens.paper2;
  const eyebrow = zone.eyebrow || zone.label;
  return `<g class="dd-zone" data-zone-id="${escapeXml(zone.id)}">
  <rect x="${zone.x}" y="${zone.y}" width="${zone.width}" height="${zone.height}" rx="10" fill="${fill}" stroke="${stroke}" stroke-width="1" stroke-dasharray="5,4"/>
  <text x="${zone.x + 12}" y="${zone.y + 18}" font-family="${escapeXml(typo.monoFont)}" font-size="9" font-weight="600" letter-spacing="0.14em" fill="${zone.accent ? tokens.accent : tokens.soft}">${escapeXml(eyebrow.toUpperCase())}</text>
</g>`;
}

export function renderEdgeSvg(
  edge: PositionedEdge,
  tokens: DesignTokens,
  typo: TypographyTokens,
  animated: boolean,
): string {
  const stroke =
    edge.role === "accent"
      ? tokens.accent
      : edge.role === "link"
        ? tokens.link
        : edge.role === "danger"
          ? "#dc2626"
          : tokens.muted;

  const markerId =
    edge.role === "accent"
      ? "dd-arrow-accent"
      : edge.role === "link"
        ? "dd-arrow-link"
        : "dd-arrow";

  const dash =
    edge.style === "dashed"
      ? ' stroke-dasharray="5,4"'
      : edge.style === "dotted"
        ? ' stroke-dasharray="2,3"'
        : "";

  const markerStart = edge.bidirectional ? ' marker-start="url(#dd-arrow-start)"' : "";
  const motionAttr =
    animated && edge.step ? ` data-motion-item="true" data-step="${edge.step}"` : "";

  const labelMarkup = edge.labelMask
    ? `<rect class="dd-label-mask" x="${edge.labelMask.x}" y="${edge.labelMask.y}" width="${edge.labelMask.width}" height="${edge.labelMask.height}" rx="3" fill="${tokens.paper}"/>
  <text x="${edge.labelMask.x + edge.labelMask.width / 2}" y="${edge.labelMask.y + 10}" text-anchor="middle" font-family="${escapeXml(typo.monoFont)}" font-size="8.5" fill="${stroke}">${escapeXml(truncateText(edge.labelMask.text, 26))}</text>`
    : "";

  return `<g class="dd-edge" data-edge-id="${escapeXml(edge.id)}"${motionAttr}>
  <path d="${edge.pathD}" fill="none" stroke="${stroke}" stroke-width="1.5"${dash} marker-end="url(#${markerId})"${markerStart}/>
  ${labelMarkup}
</g>`;
}

export function renderNodeSvg(
  node: PositionedRect,
  tokens: DesignTokens,
  typo: TypographyTokens,
  options: { showSublabels?: boolean; showBadges?: boolean; animated?: boolean } = {},
): string {
  const showSub = options.showSublabels ?? true;
  const showBadge = options.showBadges ?? true;
  const isFocal = Boolean(node.focal || node.status === "added" || node.status === "active");
  const isRemoved = node.status === "removed";
  const isBlocked = node.status === "blocked";

  const stroke = isFocal ? tokens.accent : isBlocked || isRemoved ? "#dc2626" : tokens.ruleSolid;

  const fill = isFocal ? tokens.accentTint : tokens.paper;
  const strokeDash = isRemoved ? ' stroke-dasharray="4,3"' : "";
  const motionAttr =
    options.animated && node.step ? ` data-motion-item="true" data-step="${node.step}"` : "";

  let shapeEl: string;
  if (node.shape === "diamond") {
    const cx = node.x + node.width / 2;
    const cy = node.y + node.height / 2;
    const pts = `${cx},${node.y} ${node.x + node.width},${cy} ${cx},${node.y + node.height} ${node.x},${cy}`;
    shapeEl = `<polygon class="dd-node-box" points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="${isFocal ? 1.8 : 1.2}"${strokeDash}/>`;
  } else if (node.shape === "pill") {
    const rx = Math.round(node.height / 2);
    shapeEl = `<rect class="dd-node-box" x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${isFocal ? 1.8 : 1.2}"${strokeDash}/>`;
  } else {
    shapeEl = `<rect class="dd-node-box" x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${isFocal ? 1.8 : 1.2}"${strokeDash}/>`;
  }

  const hasCompartments =
    (node.fields && node.fields.length > 0) || (node.methods && node.methods.length > 0);
  const iconMarkup =
    node.shape === "diamond"
      ? ""
      : renderSemanticIcon(
          node.kind,
          node.x + 10,
          node.y + 12,
          isFocal ? tokens.accent : tokens.muted,
        );
  const textX = node.shape === "diamond" ? node.x + node.width / 2 : node.x + 32;
  const anchor = node.shape === "diamond" ? ' text-anchor="middle"' : "";
  const maxLabelChars = Math.max(
    10,
    Math.floor((node.width - (node.shape === "diamond" ? 24 : 44)) / 6.8),
  );

  let bodyText: string;
  if (hasCompartments) {
    const headerY = node.y + 22;
    const lines: string[] = [
      `<text x="${textX}" y="${headerY}" font-family="${escapeXml(typo.bodyFont)}" font-size="12" font-weight="600" fill="${tokens.ink}">${escapeXml(truncateText(node.label, maxLabelChars))}</text>`,
      `<line x1="${node.x}" y1="${node.y + 32}" x2="${node.x + node.width}" y2="${node.y + 32}" stroke="${tokens.rule}" stroke-width="1"/>`,
    ];
    let curY = node.y + 46;
    for (const f of (node.fields ?? []).slice(0, 6)) {
      lines.push(
        `<text x="${node.x + 10}" y="${curY}" font-family="${escapeXml(typo.monoFont)}" font-size="9.5" fill="${tokens.muted}">${escapeXml(truncateText(f, maxLabelChars + 4))}</text>`,
      );
      curY += 14;
    }
    if (node.methods && node.methods.length > 0) {
      lines.push(
        `<line x1="${node.x}" y1="${curY - 6}" x2="${node.x + node.width}" y2="${curY - 6}" stroke="${tokens.rule}" stroke-width="1"/>`,
      );
      curY += 8;
      for (const m of node.methods.slice(0, 4)) {
        lines.push(
          `<text x="${node.x + 10}" y="${curY}" font-family="${escapeXml(typo.monoFont)}" font-size="9.5" fill="${tokens.soft}">${escapeXml(truncateText(m, maxLabelChars + 4))}</text>`,
        );
        curY += 14;
      }
    }
    bodyText = lines.join("\n  ");
  } else {
    const labelY = showSub && node.sublabel ? node.y + 24 : node.y + node.height / 2 + 4;
    const subY = node.y + 42;
    bodyText = `<text x="${textX}" y="${labelY}"${anchor} font-family="${escapeXml(typo.bodyFont)}" font-size="12" font-weight="600" fill="${tokens.ink}">${escapeXml(truncateText(node.label, maxLabelChars))}</text>${
      showSub && node.sublabel
        ? `\n  <text x="${textX}" y="${subY}"${anchor} font-family="${escapeXml(typo.monoFont)}" font-size="9" fill="${tokens.soft}">${escapeXml(truncateText(node.sublabel, maxLabelChars + 4))}</text>`
        : ""
    }`;
  }

  const badgeText =
    node.badge || (node.status && node.status !== "normal" ? node.status.toUpperCase() : "");
  const badgeMarkup =
    showBadge && badgeText
      ? (() => {
          const bw = Math.min(64, estimateTextWidth(badgeText, 8, true) + 10);
          const bx = node.x + node.width - bw - 6;
          const by = node.y + 6;
          return `<rect class="dd-badge" x="${bx}" y="${by}" width="${bw}" height="13" rx="3" fill="${tokens.paper2}" stroke="${stroke}" stroke-width="0.75"/>
  <text x="${bx + bw / 2}" y="${by + 9.5}" text-anchor="middle" font-family="${escapeXml(typo.monoFont)}" font-size="7.5" font-weight="600" fill="${isFocal ? tokens.accent : tokens.muted}">${escapeXml(truncateText(badgeText, 8))}</text>`;
        })()
      : "";

  return `<g class="dd-node" data-node-id="${escapeXml(node.id)}"${motionAttr}>
  ${shapeEl}
  ${iconMarkup}
  ${bodyText}
  ${badgeMarkup}
</g>`;
}
