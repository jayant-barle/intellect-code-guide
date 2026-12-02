import { renderDiagram } from "./renderer.ts";
import { DEFAULT_PROFILES } from "./tokens.ts";
import { sanitizeSvgSafety } from "./validator.ts";
import type { BlockRegistry, DesignProfile, DiagramDocument } from "./types.ts";

export type ExportFormat = "html" | "svg" | "png" | "pdf" | "json";

export interface ExportResult {
  format: ExportFormat;
  filename: string;
  mimeType: string;
  content: string | Uint8Array;
  blockRegistry: BlockRegistry;
}

function slugify(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "pylens-diagram"
  );
}

/**
 * Builds a minimal, standards-compliant PDF 1.4 document with diagram metadata,
 * title, and block/connection summary so PDF exports work cleanly in Node/CLI & browser.
 */
export function buildVectorPdfBytes(
  doc: DiagramDocument,
  width: number,
  height: number,
): Uint8Array {
  const safeText = (s: string) => s.replace(/[^\x20-\x7E]/g, " ").replace(/[()\\]/g, "\\$&");
  const lines: string[] = [
    `BT /F1 16 Tf 48 ${Math.max(200, 740)} Td (${safeText(doc.title)}) Tj ET`,
    `BT /F1 10 Tf 48 720 Td (${safeText(`Type: ${doc.type} | Canvas: ${width}x${height}`)}) Tj ET`,
  ];

  let y = 690;
  for (const n of doc.nodes.slice(0, 18)) {
    lines.push(
      `BT /F1 10 Tf 48 ${y} Td (${safeText(`[${n.kind}] ${n.label}${n.sublabel ? ` - ${n.sublabel}` : ""}`)}) Tj ET`,
    );
    y -= 16;
  }
  if (doc.series.length > 0) {
    for (const s of doc.series.slice(0, 4)) {
      const summary = s.values
        .slice(0, 6)
        .map((v) => `${v.label}:${v.value}`)
        .join(", ");
      lines.push(`BT /F1 9 Tf 48 ${y} Td (${safeText(`Series ${s.name}: ${summary}`)}) Tj ET`);
      y -= 14;
    }
  }
  if (doc.packetFields.length > 0) {
    const pkt = doc.packetFields
      .slice(0, 8)
      .map((f) => `${f.name}(${f.bits}b)`)
      .join(" | ");
    lines.push(`BT /F1 9 Tf 48 ${y} Td (${safeText(`Fields: ${pkt}`)}) Tj ET`);
    y -= 14;
  }
  y -= 8;
  for (const e of doc.edges.slice(0, 16)) {
    lines.push(
      `BT /F1 9 Tf 48 ${y} Td (${safeText(`${e.from} -> ${e.to}${e.label ? ` (${e.label})` : ""}`)}) Tj ET`,
    );
    y -= 14;
  }

  const stream = lines.join("\n");
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj",
    `4 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj + "\n";
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}

/**
 * Browser helper: rasterizes an SVG string to a PNG Blob at configurable scale (1x..4x).
 */
export async function renderSvgToPngBlob(
  svg: string,
  width: number,
  height: number,
  scale = 2,
): Promise<Blob> {
  if (typeof document === "undefined") {
    throw new Error("DOM Canvas is required for client-side PNG rasterization.");
  }
  const clean = sanitizeSvgSafety(svg).sanitized;
  const img = new Image();
  const svgBlob = new Blob([clean], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);

  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Failed to load SVG into Image for PNG export."));
      img.src = url;
    });

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D Canvas context unavailable.");
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Canvas PNG encoding failed."));
      }, "image/png");
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function exportDiagram(
  doc: DiagramDocument,
  profile: DesignProfile = DEFAULT_PROFILES[0],
  format: ExportFormat,
): ExportResult {
  const rendered = renderDiagram(doc, profile);
  const baseName = slugify(doc.title);

  switch (format) {
    case "html":
      return {
        format: "html",
        filename: `${baseName}.html`,
        mimeType: "text/html;charset=utf-8",
        content: rendered.html,
        blockRegistry: rendered.blockRegistry,
      };
    case "svg":
      return {
        format: "svg",
        filename: `${baseName}.svg`,
        mimeType: "image/svg+xml;charset=utf-8",
        content: `<?xml version="1.0" encoding="UTF-8"?>\n${sanitizeSvgSafety(rendered.svg).sanitized}`,
        blockRegistry: rendered.blockRegistry,
      };
    case "json":
      return {
        format: "json",
        filename: `${baseName}.blocks.json`,
        mimeType: "application/json;charset=utf-8",
        content: JSON.stringify(rendered.blockRegistry, null, 2),
        blockRegistry: rendered.blockRegistry,
      };
    case "pdf":
      return {
        format: "pdf",
        filename: `${baseName}.pdf`,
        mimeType: "application/pdf",
        content: buildVectorPdfBytes(doc, rendered.layout.width, rendered.layout.height),
        blockRegistry: rendered.blockRegistry,
      };
    case "png":
      // Synchronous fallback returns SVG payload metadata; browser uses renderSvgToPngBlob(scale)
      return {
        format: "png",
        filename: `${baseName}.png`,
        mimeType: "image/png",
        content: new TextEncoder().encode(sanitizeSvgSafety(rendered.svg).sanitized),
        blockRegistry: rendered.blockRegistry,
      };
  }
}
