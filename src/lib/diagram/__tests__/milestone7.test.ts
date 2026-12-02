import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  diagramCheckTool,
  diagramDoctorTool,
  diagramExportTool,
  diagramRenderTool,
  resolveSafeWorkspacePath,
} from "../tools.ts";
import { buildSampleDocument } from "../layouts.ts";
import { renderDiagram } from "../renderer.ts";
import { DEFAULT_PROFILES } from "../tokens.ts";

describe("Milestone 7: CLI/MCP Tools, Path Safety & Edge Cases", () => {
  it("rejects path traversal outside workspace root", () => {
    assert.throws(
      () => resolveSafeWorkspacePath("/tmp/workspace", "../etc/passwd"),
      /Path traversal rejected/,
    );
    assert.throws(
      () => resolveSafeWorkspacePath("/tmp/workspace", "foo\0bar"),
      /Invalid file path/,
    );
  });

  it("runs diagramDoctorTool, diagramRenderTool, diagramCheckTool, and diagramExportTool", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pylens-diag-"));
    try {
      const doc = buildSampleDocument("architecture");
      fs.writeFileSync(path.join(tmp, "arch.json"), JSON.stringify(doc), "utf8");

      const rendered = diagramRenderTool(tmp, "arch.json", "out/arch.html");
      assert.equal(rendered.valid, true);
      assert.ok(fs.existsSync(path.join(tmp, "out/arch.html")));

      const checked = diagramCheckTool(tmp, "arch.json");
      assert.equal(checked.valid, true);

      const exported = diagramExportTool(tmp, "arch.json", "out/arch.pdf", "pdf");
      assert.equal(exported.format, "pdf");
      assert.ok(fs.existsSync(path.join(tmp, "out/arch.pdf")));

      const docHealth = diagramDoctorTool(process.cwd());
      assert.equal(docHealth.diagramEngineInstalled, true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("handles large diagrams cleanly without crashing", () => {
    const nodes = Array.from({ length: 24 }, (_, i) => ({
      id: `svc-${i}`,
      label: `Service ${i + 1}`,
      kind: "service" as const,
      focal: i === 0,
    }));
    const edges = Array.from({ length: 23 }, (_, i) => ({
      from: `svc-${i}`,
      to: `svc-${i + 1}`,
      role: "default" as const,
      style: "solid" as const,
    }));
    const res = renderDiagram(
      {
        type: "architecture",
        title: "Large 24-Node Topology",
        nodes,
        zones: [],
        edges,
        series: [],
        categories: [],
        packetFields: [],
        animation: { mode: "none", stepDurationMs: 480, holdDurationMs: 720 },
      },
      DEFAULT_PROFILES[0],
    );
    assert.equal(res.blockRegistry.blocks.length, 24);
    assert.equal(res.blockRegistry.connections.length, 23);
  });
});
