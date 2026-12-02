import readline from "node:readline";
import {
  diagramCheckTool,
  diagramDoctorTool,
  diagramExportTool,
  diagramRenderTool,
} from "./tools.ts";
import type { ExportFormat } from "./exporter.ts";

const WORKSPACE_ROOT = process.cwd();

const TOOLS = [
  {
    name: "diagram_check",
    description:
      "Validate a diagram JSON/SVG/HTML file for geometry, accessibility, and SVG safety.",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string" } },
      required: ["path"],
    },
  },
  {
    name: "diagram_render",
    description: "Render a diagram JSON file to standalone HTML or SVG with auto-fix.",
    inputSchema: {
      type: "object",
      properties: { inputPath: { type: "string" }, outputPath: { type: "string" } },
      required: ["inputPath", "outputPath"],
    },
  },
  {
    name: "diagram_export",
    description: "Export a diagram JSON file to html, svg, pdf, or json.",
    inputSchema: {
      type: "object",
      properties: {
        inputPath: { type: "string" },
        outputPath: { type: "string" },
        format: { type: "string", enum: ["html", "svg", "pdf", "json"] },
      },
      required: ["inputPath", "outputPath", "format"],
    },
  },
  {
    name: "diagram_doctor",
    description: "Diagnose PyLens Diagram Engine environment and AI configuration.",
    inputSchema: { type: "object", properties: {} },
  },
];

function handleRequest(msg: { id?: unknown; method: string; params?: Record<string, unknown> }) {
  if (msg.method === "initialize") {
    return {
      protocolVersion: "2024-11-05",
      serverInfo: { name: "pylens-diagram-mcp", version: "1.0.0" },
      capabilities: { tools: {} },
    };
  }
  if (msg.method === "tools/list") {
    return { tools: TOOLS };
  }
  if (msg.method === "tools/call") {
    const name = String(msg.params?.name || "");
    const args = (msg.params?.arguments || {}) as Record<string, string>;
    let data: unknown;
    if (name === "diagram_check") data = diagramCheckTool(WORKSPACE_ROOT, args.path);
    else if (name === "diagram_render")
      data = diagramRenderTool(WORKSPACE_ROOT, args.inputPath, args.outputPath);
    else if (name === "diagram_export") {
      data = diagramExportTool(
        WORKSPACE_ROOT,
        args.inputPath,
        args.outputPath,
        args.format as ExportFormat,
      );
    } else if (name === "diagram_doctor") data = diagramDoctorTool(WORKSPACE_ROOT);
    else throw new Error(`Unknown tool: ${name}`);

    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  }
  return {};
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on("line", (line) => {
  if (!line.trim()) return;
  try {
    const req = JSON.parse(line);
    const result = handleRequest(req);
    if (req.id !== undefined) {
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: req.id, result }) + "\n");
    }
  } catch (err) {
    process.stdout.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32000, message: err instanceof Error ? err.message : String(err) },
      }) + "\n",
    );
  }
});
