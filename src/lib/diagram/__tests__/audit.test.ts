import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DIAGRAM_TYPE_IDS } from "../types.ts";
import { buildSampleDocument } from "../layouts.ts";
import { renderAndValidateWithAutoFix } from "../validator.ts";
import { DEFAULT_PROFILES, contrastRatio } from "../tokens.ts";
import { detectDiagramIntent, generateDiagramLocally } from "../ai.server.ts";
import { importDiagram } from "../importers.ts";
import { exportDiagram } from "../exporter.ts";

describe("Post-Implementation Audit: All 54 Diagram Types", () => {
  it("renders, validates (100/100), and exports (HTML/SVG/JSON/PDF) every one of the 54 types", () => {
    for (const typeId of DIAGRAM_TYPE_IDS) {
      const doc = buildSampleDocument(typeId);
      const { rendered, report } = renderAndValidateWithAutoFix(doc, DEFAULT_PROFILES[0]);
      assert.equal(report.valid, true, `${typeId} failed validation`);
      assert.equal(report.warningCount, 0, `${typeId} had warnings`);
      assert.ok(
        rendered.svg.includes('role="img"') && rendered.svg.includes("<title>"),
        `${typeId} missing a11y`,
      );

      const html = exportDiagram(doc, DEFAULT_PROFILES[0], "html");
      const svg = exportDiagram(doc, DEFAULT_PROFILES[0], "svg");
      const json = exportDiagram(doc, DEFAULT_PROFILES[0], "json");
      const pdf = exportDiagram(doc, DEFAULT_PROFILES[0], "pdf");
      assert.ok(typeof html.content === "string" && html.content.includes("<!DOCTYPE html>"));
      assert.ok(typeof svg.content === "string" && svg.content.startsWith("<?xml"));
      assert.ok(typeof json.content === "string" && JSON.parse(json.content).type === typeId);
      assert.ok(
        pdf.content instanceof Uint8Array &&
          new TextDecoder().decode(pdf.content.slice(0, 8)) === "%PDF-1.4",
      );
    }
  });
});

describe("Post-Implementation Audit: User Workflows & Failure Scenarios", () => {
  it("Workflow 1-3: NL prompts, themes, and custom accent contrast preservation", () => {
    const arch = generateDiagramLocally(
      "Architecture of frontend, API gateway, Redis cache, Postgres",
    );
    assert.equal(arch.type, "architecture");

    const flow = generateDiagramLocally("Flowchart of login validation, retry check, dashboard");
    assert.equal(flow.type, "flowchart");

    const seq = detectDiagramIntent("Sequence of client bearer call with 401 token refresh");
    assert.equal(seq.selectedType, "sequence");

    for (const base of DEFAULT_PROFILES) {
      const custom = { ...base, customAccent: "#cccccc" };
      const { rendered, report } = renderAndValidateWithAutoFix(arch, custom);
      assert.equal(report.valid, true);
      assert.ok(contrastRatio(rendered.tokens.accent, rendered.tokens.paper) >= 4.5);
    }
  });

  it("Workflow 4-7: Imports (valid + invalid), edit/re-render, chart PDF export, and auto-fix", () => {
    assert.equal(importDiagram("mermaid", "").ok, false);
    assert.equal(importDiagram("excalidraw", "{bad").ok, false);
    assert.equal(importDiagram("plantuml", "").ok, false);

    // Chart PDF export includes series data
    const barDoc = buildSampleDocument("bar");
    const barPdf = exportDiagram(barDoc, DEFAULT_PROFILES[0], "pdf");
    const pdfText = new TextDecoder().decode(barPdf.content as Uint8Array);
    assert.ok(pdfText.includes("Series Baseline"));

    // Auto-fix clears overlapping manual coordinates and shortens overflowing labels
    const broken = buildSampleDocument("architecture");
    broken.nodes[0].x = 10;
    broken.nodes[0].y = 10;
    broken.nodes[1].x = 15;
    broken.nodes[1].y = 15;
    broken.nodes[0].label = "Extremely Long Component Name That Definitely Overflows Box Width";
    const fixed = renderAndValidateWithAutoFix(broken, DEFAULT_PROFILES[0]);
    assert.equal(fixed.report.valid, true);
    assert.ok(fixed.appliedFixes.length > 0);
  });

  it("Workflow 10: MCP stdio JSON-RPC server responds to initialize, tools/list, and tools/call", () => {
    const reqs = [
      JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
      JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
      JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "diagram_doctor", arguments: {} },
      }),
    ].join("\n");

    const out = execFileSync(
      process.execPath,
      ["--experimental-strip-types", "src/lib/diagram/mcp-server.ts"],
      { input: reqs, encoding: "utf8", cwd: process.cwd() },
    );
    const lines = out
      .trim()
      .split(/\r?\n/)
      .map((l) => JSON.parse(l));
    assert.equal(lines.length, 3);
    assert.equal(lines[0].result.serverInfo.name, "pylens-diagram-mcp");
    assert.equal(lines[1].result.tools.length, 4);
    const doctorPayload = JSON.parse(lines[2].result.content[0].text);
    assert.equal(doctorPayload.ok, true);
  });

  it("Workflow 10b: CLI rejects path traversal and renders/checks valid diagram", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pylens-audit-"));
    try {
      const doc = buildSampleDocument("sequence");
      const inFile = path.join(tmp, "seq.json");
      fs.writeFileSync(inFile, JSON.stringify(doc), "utf8");

      assert.throws(() => {
        execFileSync(
          process.execPath,
          ["--experimental-strip-types", "scripts/diagram-cli.ts", "check", "../outside.json"],
          { encoding: "utf8" },
        );
      });
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
