import { z } from "zod";

/**
 * Exact 54 diagram types from the cathrynlavery/diagram-design inventory.
 */
export const DIAGRAM_TYPE_IDS = [
  "architecture",
  "architecture-delta",
  "it-state",
  "flowchart",
  "sequence",
  "state",
  "er",
  "steps",
  "timeline",
  "git-graph",
  "swimlane",
  "quadrant",
  "radar",
  "polar",
  "loop",
  "nested",
  "tree",
  "org-chart",
  "layers",
  "exploded",
  "axonometric-plan",
  "venn",
  "pyramid",
  "bar",
  "waterfall",
  "treemap",
  "heatmap",
  "line",
  "gantt",
  "scatter",
  "high-level",
  "process",
  "medallion",
  "data-flow",
  "dp-integration",
  "dp-security-matrix",
  "sankey",
  "fishbone",
  "wardley",
  "kanban",
  "journey",
  "service-blueprint",
  "deployment",
  "dependency",
  "uml-class",
  "story-map",
  "db-schema",
  "sbgn",
  "requirement-traceability",
  "event-modeling",
  "unit-grid",
  "schedule-network",
  "packet-structure",
  "procedure-chart",
] as const;

export type DiagramTypeId = (typeof DIAGRAM_TYPE_IDS)[number];

export const DIAGRAM_CATEGORIES = [
  "architecture-system",
  "behavior-flow",
  "data-modeling",
  "charts-quantitative",
  "planning-product",
  "hierarchy-structure",
  "specialized-engineering",
] as const;

export type DiagramCategory = (typeof DIAGRAM_CATEGORIES)[number];

export const LAYOUT_FAMILIES = [
  "topology",
  "delta",
  "flowchart",
  "sequence",
  "state-machine",
  "entity-schema",
  "steps-process",
  "timeline-gantt",
  "swimlane-blueprint",
  "hierarchy-tree",
  "layers-medallion",
  "matrix-grid",
  "cartesian-chart",
  "radial-chart",
  "sankey-flow",
  "board-map",
  "axonometric",
  "packet-bitfield",
  "venn-pyramid",
] as const;

export type LayoutFamily = (typeof LAYOUT_FAMILIES)[number];

export const NODE_KINDS = [
  "service",
  "database",
  "api",
  "user",
  "server",
  "external",
  "queue",
  "cache",
  "storage",
  "decision",
  "process",
  "state",
  "terminal",
  "actor",
  "class",
  "table",
  "zone",
  "note",
] as const;

export type NodeKind = (typeof NODE_KINDS)[number];

export const EDGE_ROLES = ["default", "accent", "link", "muted", "danger"] as const;
export type EdgeRole = (typeof EDGE_ROLES)[number];

export const EDGE_STYLES = ["solid", "dashed", "dotted"] as const;
export type EdgeStyle = (typeof EDGE_STYLES)[number];

export const ANIMATION_MODES = ["none", "reveal", "step", "loop"] as const;
export type AnimationMode = (typeof ANIMATION_MODES)[number];

export const SIZE_PRESETS = ["compact", "standard", "wide", "presentation"] as const;
export type SizePreset = (typeof SIZE_PRESETS)[number];

export const DETAIL_PRESETS = ["overview", "balanced", "detailed"] as const;
export type DetailPreset = (typeof DETAIL_PRESETS)[number];

export const diagramNodeSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  sublabel: z.string().optional(),
  kind: z.enum(NODE_KINDS).default("service"),
  zoneId: z.string().optional(),
  focal: z.boolean().optional(),
  badge: z.string().optional(),
  status: z.enum(["normal", "added", "removed", "changed", "blocked", "active"]).optional(),
  fields: z.array(z.string()).optional(),
  methods: z.array(z.string()).optional(),
  value: z.number().optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  step: z.number().int().min(1).max(12).optional(),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});

export type DiagramNode = z.infer<typeof diagramNodeSchema>;

export const diagramZoneSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  eyebrow: z.string().optional(),
  parentId: z.string().optional(),
  accent: z.boolean().optional(),
});

export type DiagramZone = z.infer<typeof diagramZoneSchema>;

export const diagramEdgeSchema = z.object({
  id: z.string().optional(),
  from: z.string().min(1),
  to: z.string().min(1),
  label: z.string().optional(),
  role: z.enum(EDGE_ROLES).default("default"),
  style: z.enum(EDGE_STYLES).default("solid"),
  bidirectional: z.boolean().optional(),
  step: z.number().int().min(1).max(12).optional(),
  value: z.number().optional(),
});

export type DiagramEdge = z.infer<typeof diagramEdgeSchema>;

export const diagramSeriesSchema = z.object({
  name: z.string().min(1),
  focal: z.boolean().optional(),
  values: z.array(
    z.object({
      label: z.string(),
      value: z.number(),
      y: z.number().optional(),
      size: z.number().optional(),
    }),
  ),
});

export type DiagramSeries = z.infer<typeof diagramSeriesSchema>;

export const diagramPacketFieldSchema = z.object({
  name: z.string().min(1),
  bits: z.number().int().min(1),
  description: z.string().optional(),
  focal: z.boolean().optional(),
});

export type DiagramPacketField = z.infer<typeof diagramPacketFieldSchema>;

export const animationConfigSchema = z.object({
  mode: z.enum(ANIMATION_MODES).default("none"),
  stepDurationMs: z.number().int().min(100).max(2000).default(480),
  holdDurationMs: z.number().int().min(150).max(3000).default(720),
});

export type AnimationConfig = z.infer<typeof animationConfigSchema>;

export const diagramDocumentSchema = z.object({
  id: z.string().optional(),
  type: z.enum(DIAGRAM_TYPE_IDS),
  variant: z.string().optional(),
  title: z.string().min(1),
  subtitle: z.string().optional(),
  eyebrow: z.string().optional(),
  callout: z.string().optional(),
  explanation: z.string().optional(),
  nodes: z.array(diagramNodeSchema).default([]),
  zones: z.array(diagramZoneSchema).default([]),
  edges: z.array(diagramEdgeSchema).default([]),
  series: z.array(diagramSeriesSchema).default([]),
  categories: z.array(z.string()).default([]),
  packetFields: z.array(diagramPacketFieldSchema).default([]),
  matrix: z
    .object({
      rows: z.array(z.string()),
      cols: z.array(z.string()),
      cells: z.array(z.array(z.union([z.number(), z.string()]))),
    })
    .optional(),
  quadrantAxes: z
    .object({
      xLow: z.string(),
      xHigh: z.string(),
      yLow: z.string(),
      yHigh: z.string(),
    })
    .optional(),
  animation: animationConfigSchema.default({
    mode: "none",
    stepDurationMs: 480,
    holdDurationMs: 720,
  }),
});

export type DiagramDocument = z.infer<typeof diagramDocumentSchema>;

export interface DesignTokens {
  paper: string;
  paper2: string;
  ink: string;
  inkStrong: string;
  muted: string;
  soft: string;
  rule: string;
  ruleSolid: string;
  accent: string;
  accentTint: string;
  link: string;
  series: [string, string, string, string, string];
}

export interface TypographyTokens {
  titleFont: string;
  bodyFont: string;
  monoFont: string;
}

export const designProfileSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  skin: z.enum(["editorial", "pylens", "terminal", "custom"]).default("editorial"),
  theme: z.enum(["light", "dark"]).default("dark"),
  customAccent: z.string().optional(),
  sizePreset: z.enum(SIZE_PRESETS).default("standard"),
  detailPreset: z.enum(DETAIL_PRESETS).default("balanced"),
  dottedPaper: z.boolean().default(false),
  projectName: z.string().optional(),
});

export type DesignProfile = z.infer<typeof designProfileSchema>;

export type ValidationSeverity = "error" | "warning" | "info";

export type ValidationCategory =
  | "overlap"
  | "text-overflow"
  | "out-of-bounds"
  | "connector-attachment"
  | "arrow-intersection"
  | "clipped-label"
  | "crowded-connection"
  | "accessibility"
  | "svg-safety";

export interface ValidationFinding {
  id: string;
  category: ValidationCategory;
  severity: ValidationSeverity;
  message: string;
  suggestion: string;
  elementIds?: string[];
  autoFixable: boolean;
}

export interface ValidationReport {
  valid: boolean;
  score: number;
  errorCount: number;
  warningCount: number;
  findings: ValidationFinding[];
}

export interface PositionedRect {
  id: string;
  label: string;
  sublabel?: string;
  kind: NodeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  zoneId?: string;
  focal?: boolean;
  badge?: string;
  status?: DiagramNode["status"];
  fields?: string[];
  methods?: string[];
  step?: number;
  shape?: "rect" | "diamond" | "pill" | "cylinder" | "circle" | "actor";
}

export interface PositionedZone {
  id: string;
  label: string;
  eyebrow?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  accent?: boolean;
}

export interface PositionedLabelMask {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  edgeId: string;
}

export interface PositionedEdge {
  id: string;
  from: string;
  to: string;
  points: Array<{ x: number; y: number }>;
  pathD: string;
  label?: string;
  labelMask?: PositionedLabelMask;
  role: EdgeRole;
  style: EdgeStyle;
  bidirectional?: boolean;
  step?: number;
}

export interface CustomGeometryItem {
  id: string;
  kind: "label" | "shape";
  text?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  containerId?: string;
}

export interface LayoutResult {
  width: number;
  height: number;
  nodes: PositionedRect[];
  zones: PositionedZone[];
  edges: PositionedEdge[];
  customSvg: string;
  customBounds?: CustomGeometryItem[];
  blockRegistry: BlockRegistry;
}

export interface BlockRegistry {
  version: "1.0";
  diagramId: string;
  type: DiagramTypeId;
  title: string;
  width: number;
  height: number;
  blocks: Array<{
    id: string;
    kind: string;
    label: string;
    sublabel?: string;
    bbox: { x: number; y: number; width: number; height: number };
    zoneId?: string;
  }>;
  connections: Array<{
    id: string;
    from: string;
    to: string;
    label?: string;
    role: EdgeRole;
  }>;
}
