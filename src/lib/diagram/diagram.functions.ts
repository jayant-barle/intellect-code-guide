import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { compareDiagramResults } from "./dual-run";
import {
  generateDiagramViaPython,
  importDiagramViaPython,
  isDualRunParityEnabled,
  isPythonDiagramsEnabled,
  renderDiagramViaPython,
} from "./python-api";
import { designProfileSchema, diagramDocumentSchema, DIAGRAM_TYPE_IDS } from "./types";

const generateInputSchema = z.object({
  prompt: z.string().min(2, "Describe what you want to visualize").max(4000),
  preferredType: z.enum(DIAGRAM_TYPE_IDS).optional(),
  profile: designProfileSchema.optional(),
});

const renderInputSchema = z.object({
  document: diagramDocumentSchema,
  profile: designProfileSchema.optional(),
});

const importInputSchema = z.object({
  format: z.enum(["mermaid", "drawio", "excalidraw", "plantuml"]),
  source: z.string().min(1).max(100000),
  title: z.string().optional(),
  profile: designProfileSchema.optional(),
});

export const generateDiagramFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => generateInputSchema.parse(data))
  .handler(async ({ data }) => {
    if (isPythonDiagramsEnabled()) {
      return generateDiagramViaPython({
        prompt: data.prompt,
        preferredType: data.preferredType,
        profile: data.profile,
      });
    }
    const { generateDiagramFromPrompt } = await import("./ai.server");
    const res = await generateDiagramFromPrompt(data.prompt, {
      preferredType: data.preferredType,
      profile: data.profile,
    });
    return {
      document: res.document,
      intent: res.intent,
      source: res.source,
      svg: res.rendered.svg,
      html: res.rendered.html,
      blockRegistry: res.rendered.blockRegistry,
      report: res.report,
      appliedFixes: res.appliedFixes,
    };
  });

export const renderDiagramFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => renderInputSchema.parse(data))
  .handler(async ({ data }) => {
    if (isPythonDiagramsEnabled()) {
      return renderDiagramViaPython(data.document, data.profile);
    }
    const { renderAndValidateWithAutoFix } = await import("./validator");
    const { DEFAULT_PROFILES } = await import("./tokens");
    const res = renderAndValidateWithAutoFix(data.document, data.profile ?? DEFAULT_PROFILES[0]);
    const tsOut = {
      svg: res.rendered.svg,
      html: res.rendered.html,
      blockRegistry: res.rendered.blockRegistry,
      report: res.report,
      appliedFixes: res.appliedFixes,
    };
    if (isDualRunParityEnabled()) {
      try {
        const pyOut = await renderDiagramViaPython(data.document, data.profile);
        const parity = compareDiagramResults(
          "render",
          tsOut as unknown as Record<string, unknown>,
          pyOut as unknown as Record<string, unknown>,
          ["svg", "blockRegistry", "report", "appliedFixes"],
        );
        if (!parity.match) {
          console.warn("[Diagram Dual-Run Parity] render differences:", parity.differences);
        }
      } catch (err) {
        console.warn("[Diagram Dual-Run Parity] Python render check skipped:", err);
      }
    }
    return tsOut;
  });

export const importDiagramFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => importInputSchema.parse(data))
  .handler(async ({ data }) => {
    if (isPythonDiagramsEnabled()) {
      return importDiagramViaPython({
        format: data.format,
        source: data.source,
        title: data.title,
        profile: data.profile,
      });
    }
    const { importDiagram } = await import("./importers");
    const { renderAndValidateWithAutoFix } = await import("./validator");
    const { DEFAULT_PROFILES } = await import("./tokens");

    const imported = importDiagram(data.format, data.source, data.title);
    if (!imported.ok || !imported.document) {
      return {
        ok: false as const,
        errors: imported.errors,
        warnings: imported.warnings,
        preservedSource: imported.preservedSource,
      };
    }

    const res = renderAndValidateWithAutoFix(
      imported.document,
      data.profile ?? DEFAULT_PROFILES[0],
    );
    const tsOut = {
      ok: true as const,
      document: imported.document,
      warnings: imported.warnings,
      preservedSource: imported.preservedSource,
      svg: res.rendered.svg,
      html: res.rendered.html,
      blockRegistry: res.rendered.blockRegistry,
      report: res.report,
      appliedFixes: res.appliedFixes,
    };
    if (isDualRunParityEnabled()) {
      try {
        const pyOut = await importDiagramViaPython({
          format: data.format,
          source: data.source,
          title: data.title,
          profile: data.profile,
        });
        const parity = compareDiagramResults(
          "import",
          tsOut as unknown as Record<string, unknown>,
          pyOut as unknown as Record<string, unknown>,
          ["ok", "document", "svg", "blockRegistry", "report"],
        );
        if (!parity.match) {
          console.warn("[Diagram Dual-Run Parity] import differences:", parity.differences);
        }
      } catch (err) {
        console.warn("[Diagram Dual-Run Parity] Python import check skipped:", err);
      }
    }
    return tsOut;
  });
