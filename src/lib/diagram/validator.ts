import { estimateTextWidth, truncateText } from "./primitives.ts";
import { renderDiagram, type RenderedDiagram } from "./renderer.ts";
import { contrastRatio, DEFAULT_PROFILES, GEOMETRY_RULES } from "./tokens.ts";
import type {
  CustomGeometryItem,
  DesignProfile,
  DiagramDocument,
  PositionedEdge,
  PositionedRect,
  ValidationFinding,
  ValidationReport,
} from "./types.ts";

interface BBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

function rectsOverlap(a: BBox, b: BBox, margin = 0): boolean {
  return (
    a.x < b.x + b.width + margin &&
    a.x + a.width + margin > b.x &&
    a.y < b.y + b.height + margin &&
    a.y + a.height + margin > b.y
  );
}

function rectContains(outer: BBox, inner: BBox): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

function segmentsIntersect(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  p4: { x: number; y: number },
): boolean {
  // Orthogonal segment intersection check (excluding shared endpoints)
  const h1 = Math.abs(p1.y - p2.y) < 0.5;
  const v1 = Math.abs(p1.x - p2.x) < 0.5;
  const h2 = Math.abs(p3.y - p4.y) < 0.5;
  const v2 = Math.abs(p3.x - p4.x) < 0.5;

  if (h1 && v2) {
    const xMin = Math.min(p1.x, p2.x) + 2;
    const xMax = Math.max(p1.x, p2.x) - 2;
    const yMin = Math.min(p3.y, p4.y) + 2;
    const yMax = Math.max(p3.y, p4.y) - 2;
    return p3.x > xMin && p3.x < xMax && p1.y > yMin && p1.y < yMax;
  }
  if (v1 && h2) {
    const xMin = Math.min(p3.x, p4.x) + 2;
    const xMax = Math.max(p3.x, p4.x) - 2;
    const yMin = Math.min(p1.y, p2.y) + 2;
    const yMax = Math.max(p1.y, p2.y) - 2;
    return p1.x > xMin && p1.x < xMax && p3.y > yMin && p3.y < yMax;
  }
  return false;
}

export function sanitizeSvgSafety(svg: string): {
  safe: boolean;
  findings: ValidationFinding[];
  sanitized: string;
} {
  const findings: ValidationFinding[] = [];
  let sanitized = svg;

  const dangerousPatterns: Array<{ regex: RegExp; name: string }> = [
    { regex: /<script[\s>][\s\S]*?<\/script>/gi, name: "<script> tag" },
    { regex: /\son[a-z]+\s*=\s*["'][^"']*["']/gi, name: "inline on* event handler" },
    { regex: /javascript\s*:/gi, name: "javascript: URI" },
    { regex: /<foreignObject[\s>][\s\S]*?<\/foreignObject>/gi, name: "<foreignObject> element" },
  ];

  for (const pat of dangerousPatterns) {
    if (pat.regex.test(sanitized)) {
      findings.push({
        id: `safety-${pat.name.replace(/\W+/g, "-")}`,
        category: "svg-safety",
        severity: "error",
        message: `Unsafe SVG construct detected: ${pat.name}.`,
        suggestion: `Strip ${pat.name} before rendering or exporting.`,
        autoFixable: true,
      });
      sanitized = sanitized.replace(pat.regex, "");
    }
  }

  return { safe: findings.length === 0, findings, sanitized };
}

export function validateDiagram(
  rendered: RenderedDiagram,
  _doc: DiagramDocument,
  _profile: DesignProfile = DEFAULT_PROFILES[0],
): ValidationReport {
  const findings: ValidationFinding[] = [];
  const { layout, svg, tokens } = rendered;
  const nodes = layout.nodes;
  const edges = layout.edges;

  // 1. Overlapping nodes
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      if (rectContains(a, b) || rectContains(b, a)) continue;
      if (rectsOverlap(a, b, 0)) {
        findings.push({
          id: `overlap-${a.id}-${b.id}`,
          category: "overlap",
          severity: "error",
          message: `Nodes "${a.label}" and "${b.label}" overlap.`,
          suggestion: `Increase spacing between "${a.id}" and "${b.id}" by at least ${GEOMETRY_RULES.minNodeGap}px.`,
          elementIds: [a.id, b.id],
          autoFixable: true,
        });
      }
    }
  }

  // 2. Out-of-bounds & Text overflow
  for (const n of nodes) {
    if (n.x < 0 || n.y < 0 || n.x + n.width > layout.width || n.y + n.height > layout.height) {
      findings.push({
        id: `oob-${n.id}`,
        category: "out-of-bounds",
        severity: "error",
        message: `Node "${n.label}" extends outside canvas (${layout.width}x${layout.height}).`,
        suggestion: "Expand canvas viewBox or reposition node inside margins.",
        elementIds: [n.id],
        autoFixable: true,
      });
    }
    const textW = estimateTextWidth(n.label, 12, false);
    if (textW > n.width - 24) {
      findings.push({
        id: `overflow-${n.id}`,
        category: "text-overflow",
        severity: "warning",
        message: `Label "${n.label}" (${textW}px) may overflow node width (${n.width}px).`,
        suggestion: "Widen node box or shorten label.",
        elementIds: [n.id],
        autoFixable: true,
      });
    }
  }

  // 2b. Custom SVG structured geometry (charts, matrices, treemaps, bitfields)
  const customBounds = layout.customBounds ?? [];
  const customShapeMap = new Map(
    customBounds.filter((item) => item.kind === "shape").map((item) => [item.id, item]),
  );
  const customLabels = customBounds.filter((item) => item.kind === "label");

  for (const item of customBounds) {
    if (
      item.x < 0 ||
      item.y < 0 ||
      item.x + item.width > layout.width ||
      item.y + item.height > layout.height
    ) {
      findings.push({
        id: `custom-oob-${item.id}`,
        category: "out-of-bounds",
        severity: "error",
        message: `Custom element "${item.text || item.id}" extends outside canvas (${layout.width}x${layout.height}).`,
        suggestion: "Expand canvas viewBox or tighten chart margins.",
        elementIds: [item.id],
        autoFixable: false,
      });
    }
    if (item.kind === "label" && item.containerId) {
      const container = customShapeMap.get(item.containerId);
      if (container && item.width > container.width - 4) {
        findings.push({
          id: `custom-overflow-${item.id}`,
          category: "text-overflow",
          severity: "warning",
          message: `Label "${item.text || item.id}" (${item.width}px) exceeds container width (${container.width}px).`,
          suggestion: "Shorten label or widen container.",
          elementIds: [item.id, container.id],
          autoFixable: false,
        });
      }
    }
  }

  for (let i = 0; i < customLabels.length; i++) {
    for (let j = i + 1; j < customLabels.length; j++) {
      const a = customLabels[i];
      const b = customLabels[j];
      if (rectsOverlap(a, b, 0)) {
        findings.push({
          id: `custom-overlap-${a.id}-${b.id}`,
          category: "overlap",
          severity: "warning",
          message: `Custom labels "${a.text || a.id}" and "${b.text || b.id}" overlap.`,
          suggestion: "Reduce label density, shorten labels, or use a wider size preset.",
          elementIds: [a.id, b.id],
          autoFixable: false,
        });
      }
    }
  }

  // 3. Connector attachments, clipped labels, intersections, crowded connections
  const endpoints: Array<{ edgeId: string; x: number; y: number }> = [];
  for (const e of edges) {
    // Diagonal segment check
    for (let k = 0; k < e.points.length - 1; k++) {
      const p1 = e.points[k];
      const p2 = e.points[k + 1];
      const dx = Math.abs(p1.x - p2.x);
      const dy = Math.abs(p1.y - p2.y);
      if (dx > 1 && dy > 1) {
        findings.push({
          id: `diag-${e.id}-${k}`,
          category: "connector-attachment",
          severity: "error",
          message: `Connector "${e.id}" has a diagonal segment (${p1.x},${p1.y}) -> (${p2.x},${p2.y}).`,
          suggestion: "Route all connectors orthogonally with rounded corners.",
          elementIds: [e.id],
          autoFixable: true,
        });
      }
    }

    if (e.points.length >= 2) {
      endpoints.push({ edgeId: e.id, x: e.points[0].x, y: e.points[0].y });
      endpoints.push({
        edgeId: e.id,
        x: e.points[e.points.length - 1].x,
        y: e.points[e.points.length - 1].y,
      });
    }

    // Clipped label mask check against all nodes
    if (e.labelMask) {
      for (const n of nodes) {
        if (rectsOverlap(e.labelMask, n, 0)) {
          findings.push({
            id: `clipped-label-${e.id}-${n.id}`,
            category: "clipped-label",
            severity: "warning",
            message: `Label "${e.labelMask.text}" overlaps node "${n.label}" and may be clipped.`,
            suggestion: "Offset label mask along an open connector segment.",
            elementIds: [e.id, n.id],
            autoFixable: true,
          });
        }
      }
    }
  }

  // Crowded connection endpoints (< 10px apart)
  for (let i = 0; i < endpoints.length; i++) {
    for (let j = i + 1; j < endpoints.length; j++) {
      if (endpoints[i].edgeId === endpoints[j].edgeId) continue;
      const dist = Math.hypot(endpoints[i].x - endpoints[j].x, endpoints[i].y - endpoints[j].y);
      if (dist < 10) {
        findings.push({
          id: `crowded-${endpoints[i].edgeId}-${endpoints[j].edgeId}`,
          category: "crowded-connection",
          severity: "warning",
          message: `Connectors "${endpoints[i].edgeId}" and "${endpoints[j].edgeId}" attach within ${dist.toFixed(1)}px.`,
          suggestion: `Fan attach points at least ${GEOMETRY_RULES.minAttachPointSpacing}px apart.`,
          elementIds: [endpoints[i].edgeId, endpoints[j].edgeId],
          autoFixable: true,
        });
      }
    }
  }

  // Arrow intersections
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const e1 = edges[i];
      const e2 = edges[j];
      let intersects = false;
      for (let a = 0; a < e1.points.length - 1 && !intersects; a++) {
        for (let b = 0; b < e2.points.length - 1 && !intersects; b++) {
          if (segmentsIntersect(e1.points[a], e1.points[a + 1], e2.points[b], e2.points[b + 1])) {
            intersects = true;
          }
        }
      }
      if (intersects) {
        findings.push({
          id: `intersect-${e1.id}-${e2.id}`,
          category: "arrow-intersection",
          severity: "info",
          message: `Connectors "${e1.id}" and "${e2.id}" cross each other.`,
          suggestion: "Reorder nodes or apply a bridge/lane offset to reduce crossings.",
          elementIds: [e1.id, e2.id],
          autoFixable: false,
        });
      }
    }
  }

  // 4. Accessibility & WCAG Contrast
  if (!svg.includes("<title>") || !svg.includes('role="img"') || !svg.includes("aria-label=")) {
    findings.push({
      id: "a11y-svg-meta",
      category: "accessibility",
      severity: "error",
      message: 'SVG is missing <title>, role="img", or aria-label.',
      suggestion: "Include accessible SVG metadata on the root <svg> element.",
      autoFixable: true,
    });
  }
  const inkContrast = contrastRatio(tokens.ink, tokens.paper);
  if (inkContrast < 4.5) {
    findings.push({
      id: "a11y-contrast-ink",
      category: "accessibility",
      severity: "error",
      message: `Primary ink contrast (${inkContrast.toFixed(2)}:1) is below WCAG AA 4.5:1.`,
      suggestion: "Select a higher-contrast theme or adjust ink/paper tokens.",
      autoFixable: false,
    });
  }

  // 5. SVG Safety
  const safety = sanitizeSvgSafety(svg);
  findings.push(...safety.findings);

  const errorCount = findings.filter((f) => f.severity === "error").length;
  const warningCount = findings.filter((f) => f.severity === "warning").length;
  const score = Math.max(0, 100 - errorCount * 20 - warningCount * 8);

  return {
    valid: errorCount === 0,
    score,
    errorCount,
    warningCount,
    findings,
  };
}

/**
 * Automated render -> validate -> fix cycle (up to 3 passes).
 */
export function renderAndValidateWithAutoFix(
  doc: DiagramDocument,
  profile: DesignProfile = DEFAULT_PROFILES[0],
  maxPasses = 3,
): {
  rendered: RenderedDiagram;
  report: ValidationReport;
  appliedFixes: string[];
} {
  const workingDoc: DiagramDocument = {
    ...doc,
    nodes: doc.nodes.map((n) => ({ ...n })),
    edges: doc.edges.map((e) => ({ ...e })),
  };
  const appliedFixes: string[] = [];

  let rendered = renderDiagram(workingDoc, profile);
  let report = validateDiagram(rendered, workingDoc, profile);

  for (let pass = 0; pass < maxPasses && (!report.valid || report.warningCount > 0); pass++) {
    let changed = false;

    for (const f of report.findings) {
      if (f.category === "text-overflow" && f.elementIds?.[0]) {
        const node = workingDoc.nodes.find((n) => n.id === f.elementIds![0]);
        if (node && node.label.length > 28) {
          node.label = truncateText(node.label, 26);
          appliedFixes.push(`Shortened overflowing label on "${node.id}".`);
          changed = true;
        }
      }
      if (f.category === "overlap" && f.elementIds) {
        for (const id of f.elementIds) {
          const node = workingDoc.nodes.find((n) => n.id === id);
          if (node && (node.x !== undefined || node.y !== undefined)) {
            delete node.x;
            delete node.y;
            appliedFixes.push(`Cleared overlapping manual coordinates on "${id}".`);
            changed = true;
          }
        }
      }
      if (f.category === "svg-safety") {
        const clean = sanitizeSvgSafety(rendered.svg);
        rendered = { ...rendered, svg: clean.sanitized };
        appliedFixes.push("Stripped unsafe SVG constructs.");
        changed = true;
      }
    }

    if (!changed) break;
    rendered = renderDiagram(workingDoc, profile);
    report = validateDiagram(rendered, workingDoc, profile);
  }

  // Also ensure exported SVG is always sanitized
  const clean = sanitizeSvgSafety(rendered.svg);
  if (!clean.safe) {
    rendered = { ...rendered, svg: clean.sanitized };
    appliedFixes.push("Sanitized unsafe SVG output.");
    report = validateDiagram(rendered, workingDoc, profile);
  }

  return { rendered, report, appliedFixes };
}

/**
 * Validates raw positioned geometry directly (useful for testing custom/imported layouts).
 */
export function validateRawGeometry(
  nodes: PositionedRect[],
  edges: PositionedEdge[],
  width: number,
  height: number,
  customBounds: CustomGeometryItem[] = [],
): ValidationFinding[] {
  const mockRendered: RenderedDiagram = {
    svg: '<svg role="img" aria-label="check"><title>check</title></svg>',
    html: "",
    layout: {
      width,
      height,
      nodes,
      zones: [],
      edges,
      customSvg: "",
      customBounds,
      blockRegistry: {
        version: "1.0",
        diagramId: "check",
        type: "architecture",
        title: "check",
        width,
        height,
        blocks: [],
        connections: [],
      },
    },
    blockRegistry: {
      version: "1.0",
      diagramId: "check",
      type: "architecture",
      title: "check",
      width,
      height,
      blocks: [],
      connections: [],
    },
    tokens: {
      paper: "#f5f5f5",
      paper2: "#ececec",
      ink: "#2d3142",
      inkStrong: "#111111",
      muted: "#4f5d75",
      soft: "#5a6580",
      rule: "rgba(45,49,66,0.12)",
      ruleSolid: "#bfc0c0",
      accent: "#bf4520",
      accentTint: "rgba(191,69,32,0.08)",
      link: "#2e5aa8",
      series: ["#7c8f6f", "#5e7a9b", "#b8915a", "#9c6b50", "#6e6479"],
    },
    typography: {
      titleFont: "sans-serif",
      bodyFont: "sans-serif",
      monoFont: "monospace",
    },
  };
  return validateDiagram(mockRendered, {
    type: "architecture",
    title: "check",
    nodes: [],
    zones: [],
    edges: [],
    series: [],
    categories: [],
    packetFields: [],
    animation: { mode: "none", stepDurationMs: 480, holdDurationMs: 720 },
  }).findings;
}
