import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createDiagramRenderMemo } from "../render-memo.ts";
import { exportDiagram } from "../exporter.ts";
import { DEFAULT_PROFILES } from "../tokens.ts";
import { diagramDocumentSchema, type DiagramDocument } from "../types.ts";

function makeBaseDoc(overrides: Partial<DiagramDocument> = {}): DiagramDocument {
  return diagramDocumentSchema.parse({
    type: "architecture",
    title: "Initial Architecture",
    subtitle: "Overview",
    nodes: [
      { id: "n1", label: "API Gateway", kind: "service" },
      { id: "n2", label: "Auth Service", kind: "service" },
    ],
    edges: [{ from: "n1", to: "n2", label: "verifies" }],
    ...overrides,
  });
}

describe("createDiagramRenderMemo", () => {
  it("avoids re-running layout and validation across title keystrokes while updating SVG/registry metadata", () => {
    const memo = createDiagramRenderMemo();
    let doc = makeBaseDoc({ title: "A" });
    const profile = DEFAULT_PROFILES[0];

    const first = memo.render(doc, profile);
    assert.equal(memo.getExecutionCount(), 1);
    assert.equal(first.rendered.blockRegistry.title, "A");
    assert.ok(first.rendered.svg.includes("<title>A</title>"));

    const keystrokes = [
      "Ar",
      "Arc",
      "Arch",
      "Archi",
      "Archit",
      "Archite",
      "Architec",
      "Architect",
      "Architectu",
      "Architecture & <Flow>",
    ];

    let latest = first;
    for (const nextTitle of keystrokes) {
      doc = { ...doc, title: nextTitle };
      latest = memo.render(doc, profile);
    }

    assert.equal(memo.getExecutionCount(), 1);
    assert.equal(latest.rendered.blockRegistry.title, "Architecture & <Flow>");
    assert.ok(latest.rendered.svg.includes("<title>Architecture &amp; &lt;Flow&gt;</title>"));
    assert.ok(latest.rendered.svg.includes('aria-label="Architecture &amp; &lt;Flow&gt;"'));
    assert.deepEqual(latest.report, first.report);
    assert.deepEqual(latest.appliedFixes, first.appliedFixes);
  });

  it("recomputes when a loop diagram title changes because loop renders title in the central hub", () => {
    const memo = createDiagramRenderMemo();
    const profile = DEFAULT_PROFILES[0];
    const doc = makeBaseDoc({
      type: "loop",
      title: "Feedback Loop",
      nodes: [
        { id: "s1", label: "Plan", kind: "process" },
        { id: "s2", label: "Build", kind: "process" },
        { id: "s3", label: "Verify", kind: "process" },
      ],
      edges: [
        { from: "s1", to: "s2", style: "solid", role: "default" },
        { from: "s2", to: "s3", style: "solid", role: "default" },
        { from: "s3", to: "s1", style: "solid", role: "default" },
      ],
    });

    const first = memo.render(doc, profile);
    assert.equal(memo.getExecutionCount(), 1);

    const updated = memo.render({ ...doc, title: "CI Loop" }, profile);
    assert.equal(memo.getExecutionCount(), 2);
    assert.equal(updated.rendered.blockRegistry.title, "CI Loop");
    assert.notEqual(updated.rendered.svg, first.rendered.svg);
  });

  it("recomputes immediately when nodes, edges, or profile dimensions/theme change", () => {
    const memo = createDiagramRenderMemo();
    const baseProfile = DEFAULT_PROFILES[0];
    let doc = makeBaseDoc();

    memo.render(doc, baseProfile);
    assert.equal(memo.getExecutionCount(), 1);

    doc = {
      ...doc,
      nodes: [...doc.nodes, { id: "n3", label: "Database", kind: "database" }],
    };
    memo.render(doc, baseProfile);
    assert.equal(memo.getExecutionCount(), 2);

    doc = {
      ...doc,
      edges: [
        ...doc.edges,
        { from: "n2", to: "n3", label: "queries", style: "solid", role: "default" },
      ],
    };
    memo.render(doc, baseProfile);
    assert.equal(memo.getExecutionCount(), 3);

    memo.render(doc, { ...baseProfile, sizePreset: "presentation" });
    assert.equal(memo.getExecutionCount(), 4);

    const altProfile = DEFAULT_PROFILES[1] ?? { ...baseProfile, theme: "light" as const };
    memo.render(doc, altProfile);
    assert.equal(memo.getExecutionCount(), 5);
  });

  it("preserves updated title across html, svg, json, and pdf exports", () => {
    const doc = makeBaseDoc({ title: "Updated Export Title" });
    const profile = DEFAULT_PROFILES[0];

    const html = exportDiagram(doc, profile, "html");
    const svg = exportDiagram(doc, profile, "svg");
    const json = exportDiagram(doc, profile, "json");
    const pdf = exportDiagram(doc, profile, "pdf");

    assert.equal(html.filename, "updated-export-title.html");
    assert.ok(String(html.content).includes("Updated Export Title"));
    assert.ok(String(svg.content).includes("<title>Updated Export Title</title>"));
    assert.equal(JSON.parse(String(json.content)).title, "Updated Export Title");
    assert.ok(pdf.content instanceof Uint8Array);
    assert.ok(Buffer.from(pdf.content).toString("latin1").includes("Updated Export Title"));
  });
});
