import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DIAGRAM_TYPE_IDS } from "../types.ts";
import { buildSampleDocument } from "../layouts.ts";
import { renderDiagram } from "../renderer.ts";
import { DEFAULT_PROFILES } from "../tokens.ts";
import { fanAttachPoint, computeOrthogonalPath } from "../primitives.ts";

describe("Milestone 2: Primitives & 54-Type Deterministic Renderer", () => {
  it("renders valid SVG, HTML, and BlockRegistry for all 54 diagram types", () => {
    for (const typeId of DIAGRAM_TYPE_IDS) {
      const doc = buildSampleDocument(typeId);
      const rendered = renderDiagram(doc, DEFAULT_PROFILES[0]);
      assert.ok(rendered.svg.startsWith("<svg "), `${typeId} missing <svg>`);
      assert.ok(rendered.svg.includes("</svg>"), `${typeId} missing </svg>`);
      assert.ok(rendered.html.includes("<!DOCTYPE html>"), `${typeId} missing HTML doctype`);
      assert.equal(rendered.blockRegistry.type, typeId);
      assert.ok(rendered.layout.width > 0 && rendered.layout.height > 0);
    }
  });

  it("fans multiple attach points along a node edge with >=12px spacing", () => {
    const rect = {
      id: "n1",
      label: "Node",
      kind: "service" as const,
      x: 100,
      y: 100,
      width: 160,
      height: 64,
    };
    const p0 = fanAttachPoint(rect, "bottom", 0, 3);
    const p1 = fanAttachPoint(rect, "bottom", 1, 3);
    const p2 = fanAttachPoint(rect, "bottom", 2, 3);
    assert.ok(p1.x - p0.x >= 12);
    assert.ok(p2.x - p1.x >= 12);
    assert.equal(p0.y, 164);
  });

  it("produces rounded orthogonal paths using Q bends", () => {
    const d = computeOrthogonalPath([
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 50, y: 50 },
      { x: 100, y: 50 },
    ]);
    assert.ok(d.includes("Q 50 0"));
    assert.ok(d.includes("Q 50 50"));
  });

  it("supports static-first animation modes and prefers-reduced-motion", () => {
    const base = buildSampleDocument("architecture");
    const stepDoc = {
      ...base,
      animation: { mode: "step" as const, stepDurationMs: 480, holdDurationMs: 720 },
    };
    const rendered = renderDiagram(stepDoc, DEFAULT_PROFILES[2]);
    assert.ok(rendered.html.includes('data-motion-mode="step"'));
    assert.ok(rendered.html.includes("prefers-reduced-motion: reduce"));
    assert.ok(rendered.html.includes('data-action="replay"'));
  });
});
