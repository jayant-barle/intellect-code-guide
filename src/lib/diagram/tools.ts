import fs from "node:fs";
import path from "node:path";
import { exportDiagram, type ExportFormat } from "./exporter.ts";
import { DEFAULT_PROFILES } from "./tokens.ts";
import { diagramDocumentSchema, type DesignProfile, type DiagramDocument } from "./types.ts";
import { renderAndValidateWithAutoFix, sanitizeSvgSafety } from "./validator.ts";

/**
 * Enforces strict workspace-root sandboxing for all file-operating diagram tools.
 */
export function resolveSafeWorkspacePath(workspaceRoot: string, targetPath: string): string {
  if (!targetPath || targetPath.includes("\0")) {
    throw new Error("Invalid file path.");
  }
  const root = path.resolve(workspaceRoot);
  const resolved = path.resolve(root, targetPath);
  const rel = path.relative(root, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Path traversal rejected: "${targetPath}" escapes workspace root.`);
  }
  return resolved;
}

function loadDiagramJson(filePath: string): DiagramDocument {
  const raw = fs.readFileSync(filePath, "utf8");
  return diagramDocumentSchema.parse(JSON.parse(raw));
}

export function diagramCheckTool(
  workspaceRoot: string,
  targetPath: string,
  profile: DesignProfile = DEFAULT_PROFILES[0],
) {
  const safePath = resolveSafeWorkspacePath(workspaceRoot, targetPath);
  if (!fs.existsSync(safePath)) {
    throw new Error(`File not found: ${targetPath}`);
  }
  const ext = path.extname(safePath).toLowerCase();
  if (ext === ".svg" || ext === ".html") {
    const content = fs.readFileSync(safePath, "utf8");
    const safety = sanitizeSvgSafety(content);
    const hasA11y = content.includes("<title>") && content.includes('role="img"');
    return {
      file: targetPath,
      valid: safety.safe && hasA11y,
      findings: [
        ...safety.findings,
        ...(hasA11y
          ? []
          : [
              {
                id: "a11y-check",
                category: "accessibility" as const,
                severity: "warning" as const,
                message: 'Diagram missing <title> or role="img".',
                suggestion: "Re-render through PyLens Diagram Engine.",
                autoFixable: true,
              },
            ]),
      ],
    };
  }
  const doc = loadDiagramJson(safePath);
  const { report } = renderAndValidateWithAutoFix(doc, profile);
  return { file: targetPath, ...report };
}

export function diagramRenderTool(
  workspaceRoot: string,
  inputPath: string,
  outputPath: string,
  profile: DesignProfile = DEFAULT_PROFILES[0],
) {
  const safeIn = resolveSafeWorkspacePath(workspaceRoot, inputPath);
  const safeOut = resolveSafeWorkspacePath(workspaceRoot, outputPath);
  const doc = loadDiagramJson(safeIn);
  const { rendered, report, appliedFixes } = renderAndValidateWithAutoFix(doc, profile);
  fs.mkdirSync(path.dirname(safeOut), { recursive: true });
  const isSvg = path.extname(safeOut).toLowerCase() === ".svg";
  fs.writeFileSync(safeOut, isSvg ? rendered.svg : rendered.html, "utf8");
  return { outputPath, valid: report.valid, score: report.score, appliedFixes };
}

export function diagramExportTool(
  workspaceRoot: string,
  inputPath: string,
  outputPath: string,
  format: ExportFormat,
  profile: DesignProfile = DEFAULT_PROFILES[0],
) {
  const safeIn = resolveSafeWorkspacePath(workspaceRoot, inputPath);
  const safeOut = resolveSafeWorkspacePath(workspaceRoot, outputPath);
  const doc = loadDiagramJson(safeIn);
  const result = exportDiagram(doc, profile, format);
  fs.mkdirSync(path.dirname(safeOut), { recursive: true });
  fs.writeFileSync(safeOut, result.content);
  return { outputPath, format, mimeType: result.mimeType };
}

export function diagramDoctorTool(workspaceRoot: string) {
  const root = path.resolve(workspaceRoot);
  const hasPkg = fs.existsSync(path.join(root, "package.json"));
  const hasDiagramDir = fs.existsSync(path.join(root, "src", "lib", "diagram"));
  const hasAiKey = Boolean(
    process.env["LOVABLE_API_KEY"] ||
    process.env["OPENAI_API_KEY"] ||
    process.env["GEMINI_API_KEY"],
  );
  return {
    ok: hasPkg && hasDiagramDir,
    nodeVersion: process.version,
    workspaceRoot: root,
    diagramEngineInstalled: hasDiagramDir,
    aiGatewayConfigured: hasAiKey,
    fallbackMode: hasAiKey ? "ai-with-local-fallback" : "deterministic-local-only",
  };
}
