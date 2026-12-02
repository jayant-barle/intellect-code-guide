import { XMLParser, XMLValidator } from "fast-xml-parser";
import {
  diagramDocumentSchema,
  type DiagramDocument,
  type DiagramEdge,
  type DiagramNode,
  type DiagramTypeId,
  type DiagramZone,
  type NodeKind,
} from "./types.ts";

export type ImportFormat = "mermaid" | "drawio" | "excalidraw" | "plantuml";

export interface ImportResult {
  ok: boolean;
  sourceFormat: ImportFormat;
  preservedSource: string;
  document?: DiagramDocument;
  warnings: string[];
  errors: string[];
}

function inferKindFromLabel(label: string): NodeKind {
  const l = label.toLowerCase();
  if (l.includes("db") || l.includes("postgres") || l.includes("sql") || l.includes("mongo"))
    return "database";
  if (l.includes("redis") || l.includes("cache")) return "cache";
  if (l.includes("queue") || l.includes("kafka") || l.includes("sqs")) return "queue";
  if (l.includes("user") || l.includes("client") || l.includes("browser")) return "user";
  if (l.includes("api") || l.includes("gateway")) return "api";
  if (l.includes("server") || l.includes("worker")) return "server";
  return "service";
}

function cleanNodeLabel(raw: string): { label: string; kind?: NodeKind } {
  const trimmed = raw.trim().replace(/^["'`]|["'`]$/g, "");
  const bracket = trimmed.match(/^([A-Za-z0-9_-]+)\s*[[({<]+([^\])}>]+)[)\]}>]+$/);
  if (bracket) {
    const isDecision = trimmed.includes("{") && trimmed.includes("}");
    return { label: bracket[2].trim(), kind: isDecision ? "decision" : undefined };
  }
  return { label: trimmed };
}

function importMermaid(source: string, title?: string): ImportResult {
  const warnings: string[] = [];
  const errors: string[] = [];
  const trimmed = source.replace(/```(?:mermaid)?/gi, "").trim();
  if (!trimmed) {
    return {
      ok: false,
      sourceFormat: "mermaid",
      preservedSource: source,
      warnings,
      errors: ["Mermaid input is empty."],
    };
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("%%"));
  const header = lines[0]?.toLowerCase() ?? "";
  let type: DiagramTypeId = "flowchart";
  if (header.startsWith("sequencediagram")) type = "sequence";
  else if (header.startsWith("statediagram")) type = "state";
  else if (header.startsWith("erdiagram")) type = "er";
  else if (header.startsWith("classdiagram")) type = "uml-class";
  else if (header.startsWith("gitgraph")) type = "git-graph";
  else if (header.startsWith("gantt")) type = "gantt";
  else if (!header.startsWith("flowchart") && !header.startsWith("graph")) {
    warnings.push(`Unrecognized Mermaid header "${lines[0]}"; defaulting to flowchart.`);
  }

  const nodeMap = new Map<string, DiagramNode>();
  const edges: DiagramEdge[] = [];
  const zones: DiagramZone[] = [];
  let currentZone: string | undefined;

  const ensureNode = (rawToken: string) => {
    const idMatch = rawToken.trim().match(/^([A-Za-z0-9_-]+)/);
    const id = idMatch?.[1] || rawToken.trim();
    const cleaned = cleanNodeLabel(rawToken);
    if (!nodeMap.has(id)) {
      nodeMap.set(id, {
        id,
        label: cleaned.label || id,
        kind: cleaned.kind ?? inferKindFromLabel(cleaned.label || id),
        zoneId: currentZone,
      });
    } else if (cleaned.label && cleaned.label !== id) {
      const existing = nodeMap.get(id)!;
      existing.label = cleaned.label;
      if (cleaned.kind) existing.kind = cleaned.kind;
    }
    return id;
  };

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^subgraph\s+/i.test(line)) {
      const zLabel = line.replace(/^subgraph\s+/i, "").trim();
      const zId = `zone-${zones.length + 1}`;
      zones.push({ id: zId, label: zLabel, eyebrow: zLabel });
      currentZone = zId;
      continue;
    }
    if (line === "end") {
      currentZone = undefined;
      continue;
    }
    if (/^participant\s+/i.test(line) || /^actor\s+/i.test(line)) {
      const name = line
        .replace(/^(?:participant|actor)\s+/i, "")
        .split(/\s+as\s+/i)[0]
        .trim();
      ensureNode(name);
      continue;
    }

    // Sequence arrow: A ->> B : msg or A --> B : msg
    const seqMatch = line.match(
      /^([A-Za-z0-9_-]+)\s*(-->>|->>|-->|->)\s*([A-Za-z0-9_-]+)\s*:\s*(.+)$/,
    );
    if (seqMatch) {
      const from = ensureNode(seqMatch[1]);
      const to = ensureNode(seqMatch[3]);
      edges.push({
        from,
        to,
        label: seqMatch[4].trim(),
        role: seqMatch[2].includes(">>") ? "link" : "default",
        style: seqMatch[2].startsWith("--") ? "dashed" : "solid",
      });
      continue;
    }

    // Flowchart edge: A[Start] -->|label| B[End] or A -- label --> B
    const flowLabeled = line.match(/^(.+?)\s*(-->|-.->|==>|---)\s*\|([^|]+)\|\s*(.+)$/);
    if (flowLabeled) {
      const from = ensureNode(flowLabeled[1]);
      const to = ensureNode(flowLabeled[4]);
      edges.push({
        from,
        to,
        label: flowLabeled[3].trim(),
        role: flowLabeled[2] === "==>" ? "accent" : "default",
        style: flowLabeled[2] === "-.->" ? "dashed" : "solid",
      });
      continue;
    }

    const flowSimple = line.match(/^(.+?)\s*(-->|-.->|==>|---)\s*(.+)$/);
    if (flowSimple) {
      const from = ensureNode(flowSimple[1]);
      const to = ensureNode(flowSimple[3]);
      edges.push({
        from,
        to,
        role: flowSimple[2] === "==>" ? "accent" : "default",
        style: flowSimple[2] === "-.->" ? "dashed" : "solid",
      });
      continue;
    }

    // Standalone node declaration
    if (/^[A-Za-z0-9_-]+\s*[[({]/.test(line)) {
      ensureNode(line);
    }
  }

  const nodes = Array.from(nodeMap.values());
  if (nodes.length === 0) {
    return {
      ok: false,
      sourceFormat: "mermaid",
      preservedSource: source,
      warnings,
      errors: ["No nodes or connections could be extracted from Mermaid source."],
    };
  }

  const doc = diagramDocumentSchema.parse({
    type,
    title: title || "Imported Mermaid Diagram",
    nodes,
    zones,
    edges,
  });

  return {
    ok: true,
    sourceFormat: "mermaid",
    preservedSource: source,
    document: doc,
    warnings,
    errors,
  };
}

function sanitizeDrawioLabel(str: string): string {
  const xmlDecoded = str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));

  const stripped = xmlDecoded
    .replace(/<script[\s>][\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s>][\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ");

  return stripped
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

interface RawMxCell {
  id?: string;
  value?: string;
  style?: string;
  vertex?: string;
  edge?: string;
  source?: string;
  target?: string;
  parent?: string;
  x?: number;
  y?: number;
}

function asArray<T>(val: T | T[] | undefined): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

function collectMxCells(node: unknown, out: RawMxCell[]): void {
  if (!node || typeof node !== "object") return;
  const obj = node as Record<string, unknown>;

  for (const cell of asArray(
    obj["mxCell"] as Record<string, unknown> | Record<string, unknown>[],
  )) {
    if (!cell || typeof cell !== "object") continue;
    const geom = cell["mxGeometry"] as Record<string, unknown> | undefined;
    out.push({
      id: cell["@_id"] !== undefined ? String(cell["@_id"]) : undefined,
      value: cell["@_value"] !== undefined ? String(cell["@_value"]) : undefined,
      style: cell["@_style"] !== undefined ? String(cell["@_style"]) : undefined,
      vertex: cell["@_vertex"] !== undefined ? String(cell["@_vertex"]) : undefined,
      edge: cell["@_edge"] !== undefined ? String(cell["@_edge"]) : undefined,
      source: cell["@_source"] !== undefined ? String(cell["@_source"]) : undefined,
      target: cell["@_target"] !== undefined ? String(cell["@_target"]) : undefined,
      parent: cell["@_parent"] !== undefined ? String(cell["@_parent"]) : undefined,
      x: geom && geom["@_x"] !== undefined ? Number(geom["@_x"]) : undefined,
      y: geom && geom["@_y"] !== undefined ? Number(geom["@_y"]) : undefined,
    });
  }

  for (const wrapperKey of ["object", "UserObject"] as const) {
    for (const wrapped of asArray(
      obj[wrapperKey] as Record<string, unknown> | Record<string, unknown>[],
    )) {
      if (!wrapped || typeof wrapped !== "object") continue;
      const innerCells: RawMxCell[] = [];
      collectMxCells(wrapped, innerCells);
      for (const c of innerCells) {
        if (!c.id && wrapped["@_id"] !== undefined) c.id = String(wrapped["@_id"]);
        if (!c.value && wrapped["@_label"] !== undefined) c.value = String(wrapped["@_label"]);
        out.push(c);
      }
    }
  }

  for (const key of ["mxfile", "diagram", "mxGraphModel", "root"] as const) {
    for (const child of asArray(obj[key])) {
      collectMxCells(child, out);
    }
  }
}

function importDrawio(source: string, title?: string): ImportResult {
  const warnings: string[] = [];
  const errors: string[] = [];
  const trimmed = source.trim();

  if (!trimmed) {
    return {
      ok: false,
      sourceFormat: "drawio",
      preservedSource: source,
      warnings,
      errors: ["Draw.io XML input is empty."],
    };
  }

  if (/<!DOCTYPE\b|<!ENTITY\b/i.test(trimmed)) {
    return {
      ok: false,
      sourceFormat: "drawio",
      preservedSource: source,
      warnings,
      errors: ["XML DOCTYPE and ENTITY declarations are disallowed for security (XXE prevention)."],
    };
  }

  const validation = XMLValidator.validate(trimmed);
  if (validation !== true) {
    return {
      ok: false,
      sourceFormat: "drawio",
      preservedSource: source,
      warnings,
      errors: [
        `Malformed Draw.io XML (line ${validation.err.line}, col ${validation.err.col}): ${validation.err.msg}`,
      ],
    };
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    processEntities: false,
    parseAttributeValue: false,
    trimValues: false,
  });

  let parsed: Record<string, unknown>;
  try {
    parsed = parser.parse(trimmed) as Record<string, unknown>;
  } catch (err) {
    return {
      ok: false,
      sourceFormat: "drawio",
      preservedSource: source,
      warnings,
      errors: [`Failed to parse Draw.io XML: ${err instanceof Error ? err.message : String(err)}`],
    };
  }

  const mxfile = parsed["mxfile"] as Record<string, unknown> | undefined;
  const firstDiagram = mxfile
    ? (asArray(mxfile["diagram"])[0] as Record<string, unknown> | string | undefined)
    : undefined;
  const isCompressed =
    (typeof firstDiagram === "string" && firstDiagram.trim().length > 0) ||
    (firstDiagram &&
      typeof firstDiagram === "object" &&
      typeof firstDiagram["#text"] === "string" &&
      firstDiagram["#text"].trim().length > 0 &&
      !firstDiagram["mxGraphModel"]);
  if (isCompressed) {
    return {
      ok: false,
      sourceFormat: "drawio",
      preservedSource: source,
      warnings,
      errors: ["Compressed Draw.io <diagram> payloads are not supported; export uncompressed XML."],
    };
  }

  const cells: RawMxCell[] = [];
  collectMxCells(parsed, cells);

  if (cells.length === 0) {
    return {
      ok: false,
      sourceFormat: "drawio",
      preservedSource: source,
      warnings,
      errors: ["Invalid Draw.io XML: no <mxCell> elements found inside <mxGraphModel>/<root>."],
    };
  }

  // Identify container/group cells (cells that act as parent for other non-root cells)
  const parentCounts = new Map<string, number>();
  for (const c of cells) {
    if (c.parent && c.parent !== "0" && c.parent !== "1") {
      parentCounts.set(c.parent, (parentCounts.get(c.parent) ?? 0) + 1);
    }
  }

  const zones: DiagramZone[] = [];
  const zoneIds = new Set<string>();
  const nodes: DiagramNode[] = [];
  const nodeIds = new Set<string>();
  const rawEdges: RawMxCell[] = [];

  for (const cell of cells) {
    const id = cell.id?.trim();
    if (!id || id === "0" || id === "1") continue;

    const style = cell.style || "";
    const label = sanitizeDrawioLabel(cell.value || "");

    if (cell.edge === "1") {
      rawEdges.push(cell);
      continue;
    }

    const isContainer =
      (parentCounts.get(id) ?? 0) > 0 || style.includes("swimlane") || style.includes("group");

    if (isContainer && cell.vertex === "1") {
      zones.push({
        id,
        label: label || id,
        eyebrow: label || id,
        parentId:
          cell.parent && cell.parent !== "0" && cell.parent !== "1" ? cell.parent : undefined,
      });
      zoneIds.add(id);
      continue;
    }

    if (cell.vertex === "1") {
      let kind: NodeKind = inferKindFromLabel(label || id);
      if (style.includes("shape=cylinder")) kind = "database";
      else if (style.includes("rhombus")) kind = "decision";
      else if (style.includes("shape=umlActor")) kind = "user";

      nodes.push({
        id,
        label: label || id,
        kind,
        zoneId: cell.parent && cell.parent !== "0" && cell.parent !== "1" ? cell.parent : undefined,
        x: typeof cell.x === "number" && !Number.isNaN(cell.x) ? cell.x : undefined,
        y: typeof cell.y === "number" && !Number.isNaN(cell.y) ? cell.y : undefined,
      });
      nodeIds.add(id);
    }
  }

  const edges: DiagramEdge[] = [];
  for (const cell of rawEdges) {
    const id = cell.id?.trim();
    const from = cell.source?.trim();
    const to = cell.target?.trim();
    const label = sanitizeDrawioLabel(cell.value || "");
    const style = cell.style || "";

    if (!from || !to) {
      warnings.push(`Skipped edge "${id || "unknown"}" missing source or target reference.`);
      continue;
    }
    if (!nodeIds.has(from) || !nodeIds.has(to)) {
      warnings.push(
        `Edge "${id || `${from}->${to}`}" references missing node(s): ${from} -> ${to}.`,
      );
      continue;
    }

    edges.push({
      id,
      from,
      to,
      label: label || undefined,
      role: "default",
      style: style.includes("dashed=1") ? "dashed" : "solid",
    });
  }

  // Drop zoneId references that don't match a zone
  for (const n of nodes) {
    if (n.zoneId && !zoneIds.has(n.zoneId)) {
      delete n.zoneId;
    }
  }

  if (nodes.length === 0) {
    return {
      ok: false,
      sourceFormat: "drawio",
      preservedSource: source,
      warnings,
      errors: ["No vertex <mxCell> nodes found in Draw.io XML."],
    };
  }

  const doc = diagramDocumentSchema.parse({
    type: "architecture",
    title: title || "Imported Draw.io Diagram",
    nodes,
    zones,
    edges,
  });

  return {
    ok: true,
    sourceFormat: "drawio",
    preservedSource: source,
    document: doc,
    warnings,
    errors,
  };
}

function importExcalidraw(source: string, title?: string): ImportResult {
  const warnings: string[] = [];
  const errors: string[] = [];
  let parsed: { elements?: Array<Record<string, unknown>> };
  try {
    parsed = JSON.parse(source);
  } catch {
    return {
      ok: false,
      sourceFormat: "excalidraw",
      preservedSource: source,
      warnings,
      errors: ["Invalid Excalidraw JSON."],
    };
  }

  if (!Array.isArray(parsed.elements)) {
    return {
      ok: false,
      sourceFormat: "excalidraw",
      preservedSource: source,
      warnings,
      errors: ["Excalidraw JSON missing 'elements' array."],
    };
  }

  const textByContainer = new Map<string, string>();
  for (const el of parsed.elements) {
    if (el.type === "text" && typeof el.containerId === "string" && typeof el.text === "string") {
      textByContainer.set(el.containerId, el.text.trim());
    }
  }

  const nodes: DiagramNode[] = [];
  const edges: DiagramEdge[] = [];

  for (const el of parsed.elements) {
    if (el.isDeleted) continue;
    const id = String(el.id || "");
    if (!id) continue;

    if (el.type === "rectangle" || el.type === "diamond" || el.type === "ellipse") {
      const label = textByContainer.get(id) || id;
      nodes.push({
        id,
        label,
        kind: el.type === "diamond" ? "decision" : inferKindFromLabel(label),
      });
    } else if (el.type === "arrow" || el.type === "line") {
      const startB = el.startBinding as { elementId?: string } | undefined;
      const endB = el.endBinding as { elementId?: string } | undefined;
      if (startB?.elementId && endB?.elementId) {
        edges.push({
          id,
          from: startB.elementId,
          to: endB.elementId,
          label: textByContainer.get(id),
          role: "default",
          style: el.strokeStyle === "dashed" ? "dashed" : "solid",
        });
      }
    }
  }

  if (nodes.length === 0) {
    return {
      ok: false,
      sourceFormat: "excalidraw",
      preservedSource: source,
      warnings,
      errors: ["No shapes found in Excalidraw scene."],
    };
  }

  const doc = diagramDocumentSchema.parse({
    type: "architecture",
    title: title || "Imported Excalidraw Diagram",
    nodes,
    edges,
  });

  return {
    ok: true,
    sourceFormat: "excalidraw",
    preservedSource: source,
    document: doc,
    warnings,
    errors,
  };
}

function importPlantUml(source: string, title?: string): ImportResult {
  const warnings: string[] = [];
  const errors: string[] = [];
  if (!source.trim()) {
    return {
      ok: false,
      sourceFormat: "plantuml",
      preservedSource: source,
      warnings,
      errors: ["PlantUML input is empty."],
    };
  }

  const lines = source
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("'") && !l.startsWith("@start") && !l.startsWith("@end"));

  const nodeMap = new Map<string, DiagramNode>();
  const edges: DiagramEdge[] = [];
  let isSequence = false;

  const ensureNode = (raw: string, explicitKind?: NodeKind) => {
    const id = raw
      .replace(/[[\]"]/g, "")
      .trim()
      .replace(/\s+/g, "_");
    const label = raw.replace(/[[\]"]/g, "").trim();
    if (!nodeMap.has(id)) {
      nodeMap.set(id, { id, label, kind: explicitKind ?? inferKindFromLabel(label) });
    }
    return id;
  };

  for (const line of lines) {
    const decl = line.match(
      /^(actor|database|participant|component|queue|cloud|node)\s+"?([^"]+)"?(?:\s+as\s+([A-Za-z0-9_-]+))?/i,
    );
    if (decl) {
      const rawKind = decl[1].toLowerCase();
      if (rawKind === "participant" || rawKind === "actor") isSequence = true;
      const kind: NodeKind =
        rawKind === "database"
          ? "database"
          : rawKind === "actor"
            ? "user"
            : rawKind === "queue"
              ? "queue"
              : rawKind === "cloud"
                ? "external"
                : "service";
      const id = decl[3] || decl[2].replace(/\s+/g, "_");
      nodeMap.set(id, { id, label: decl[2].trim(), kind });
      continue;
    }

    const rel = line.match(
      /^(\[?[^\].<>-]+\]?)\s*(-->|->|\.\.>|\.\.->|<--)\s*(\[?[^\].<>:-]+\]?)(?:\s*:\s*(.+))?$/,
    );
    if (rel) {
      const from = ensureNode(rel[1]);
      const to = ensureNode(rel[3]);
      if (rel[2] === "->") isSequence = true;
      edges.push({
        from,
        to,
        label: rel[4]?.trim(),
        role: "default",
        style: rel[2].includes("..") ? "dashed" : "solid",
      });
    }
  }

  const nodes = Array.from(nodeMap.values());
  if (nodes.length === 0) {
    return {
      ok: false,
      sourceFormat: "plantuml",
      preservedSource: source,
      warnings,
      errors: ["No nodes or relationships could be parsed from PlantUML source."],
    };
  }

  const doc = diagramDocumentSchema.parse({
    type: isSequence ? "sequence" : "architecture",
    title: title || "Imported PlantUML Diagram",
    nodes,
    edges,
  });

  return {
    ok: true,
    sourceFormat: "plantuml",
    preservedSource: source,
    document: doc,
    warnings,
    errors,
  };
}

export function importDiagram(format: ImportFormat, source: string, title?: string): ImportResult {
  switch (format) {
    case "mermaid":
      return importMermaid(source, title);
    case "drawio":
      return importDrawio(source, title);
    case "excalidraw":
      return importExcalidraw(source, title);
    case "plantuml":
      return importPlantUml(source, title);
  }
}
