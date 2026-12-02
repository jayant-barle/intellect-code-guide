import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildSampleDocument } from "../layouts.ts";
import { renderDiagram } from "../renderer.ts";
import { DEFAULT_PROFILES } from "../tokens.ts";
import {
  renderAndValidateWithAutoFix,
  sanitizeSvgSafety,
  validateDiagram,
  validateRawGeometry,
} from "../validator.ts";

describe("Milestone 3: Geometry, Accessibility & Safety Validator", () => {
  it("passes validation cleanly for default rendered diagrams", () => {
    const doc = buildSampleDocument("architecture");
    const { report } = renderAndValidateWithAutoFix(doc, DEFAULT_PROFILES[0]);
    assert.equal(report.valid, true);
    assert.equal(report.errorCount, 0);
    assert.ok(report.score >= 80);
  });

  it("detects overlapping nodes and out-of-bounds elements", () => {
    const findings = validateRawGeometry(
      [
        { id: "a", label: "Service A", kind: "service", x: 10, y: 10, width: 140, height: 60 },
        { id: "b", label: "Service B", kind: "service", x: 80, y: 30, width: 140, height: 60 },
        { id: "c", label: "Outside", kind: "service", x: 950, y: 10, width: 140, height: 60 },
      ],
      [],
      1000,
      600,
    );
    assert.ok(findings.some((f) => f.category === "overlap"));
    assert.ok(findings.some((f) => f.category === "out-of-bounds"));
  });

  it("detects diagonal connectors, crowded attachments, intersections, and clipped labels", () => {
    const findings = validateRawGeometry(
      [{ id: "n1", label: "Gateway", kind: "api", x: 200, y: 100, width: 140, height: 60 }],
      [
        {
          id: "e1",
          from: "a",
          to: "b",
          points: [
            { x: 100, y: 100 },
            { x: 250, y: 200 },
          ], // diagonal
          pathD: "M 100 100 L 250 200",
          role: "default",
          style: "solid",
          labelMask: {
            id: "m1",
            text: "Calls",
            x: 210,
            y: 110,
            width: 50,
            height: 14,
            edgeId: "e1",
          },
        },
        {
          id: "e2",
          from: "c",
          to: "d",
          points: [
            { x: 102, y: 102 },
            { x: 102, y: 220 },
          ], // crowded near (100,100)
          pathD: "M 102 102 L 102 220",
          role: "default",
          style: "solid",
        },
        {
          id: "e3",
          from: "e",
          to: "f",
          points: [
            { x: 50, y: 150 },
            { x: 200, y: 150 },
          ], // intersects e2
          pathD: "M 50 150 L 200 150",
          role: "default",
          style: "solid",
        },
      ],
      1000,
      600,
    );
    assert.ok(findings.some((f) => f.category === "connector-attachment"));
    assert.ok(findings.some((f) => f.category === "crowded-connection"));
    assert.ok(findings.some((f) => f.category === "arrow-intersection"));
    assert.ok(findings.some((f) => f.category === "clipped-label"));
  });

  it("strips unsafe SVG constructs (script, onclick, javascript:, foreignObject)", () => {
    const dirty = `<svg role="img" aria-label="x"><title>x</title><script>alert(1)</script><rect onclick="evil()" x="0" y="0" width="10" height="10"/><a href="javascript:alert(2)">x</a></svg>`;
    const { safe, findings, sanitized } = sanitizeSvgSafety(dirty);
    assert.equal(safe, false);
    assert.ok(findings.length >= 3);
    assert.ok(!sanitized.includes("<script"));
    assert.ok(!sanitized.includes("onclick="));
    assert.ok(!sanitized.includes("javascript:"));
  });

  it("flags missing accessibility metadata", () => {
    const doc = buildSampleDocument("flowchart");
    const rendered = renderDiagram(doc, DEFAULT_PROFILES[0]);
    const broken = { ...rendered, svg: "<svg><rect width='10' height='10'/></svg>" };
    const report = validateDiagram(broken, doc, DEFAULT_PROFILES[0]);
    assert.ok(report.findings.some((f) => f.category === "accessibility"));
  });
});
