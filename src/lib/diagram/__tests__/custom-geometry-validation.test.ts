import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildSampleDocument } from "../layouts.ts";
import { renderDiagram } from "../renderer.ts";
import { DEFAULT_PROFILES } from "../tokens.ts";
import {
  renderAndValidateWithAutoFix,
  validateDiagram,
  validateRawGeometry,
} from "../validator.ts";
import type { DiagramTypeId } from "../types.ts";

const CUSTOM_SVG_TYPES: DiagramTypeId[] = [
  "bar",
  "line",
  "radar",
  "polar",
  "heatmap",
  "treemap",
  "packet-structure",
];

describe("TASK 08: Custom SVG Geometry Validation", () => {
  it("populates customBounds and passes validation cleanly for all 7 customSvg chart types", () => {
    for (const typeId of CUSTOM_SVG_TYPES) {
      const doc = buildSampleDocument(typeId);
      const { rendered, report } = renderAndValidateWithAutoFix(doc, DEFAULT_PROFILES[0]);
      assert.ok(
        (rendered.layout.customBounds?.length ?? 0) > 0,
        `${typeId} did not emit customBounds`,
      );
      assert.equal(report.valid, true, `${typeId} failed validation`);
      assert.equal(report.warningCount, 0, `${typeId} had warnings`);
    }
  });

  it("detects out-of-bounds custom elements and overlapping custom labels", () => {
    const findings = validateRawGeometry([], [], 800, 500, [
      { id: "l1", kind: "label", text: "January", x: 100, y: 400, width: 60, height: 12 },
      { id: "l2", kind: "label", text: "February", x: 120, y: 400, width: 60, height: 12 },
      { id: "oob", kind: "shape", x: 780, y: 100, width: 50, height: 40 },
    ]);
    assert.ok(findings.some((f) => f.category === "overlap" && f.id.includes("custom-overlap")));
    assert.ok(findings.some((f) => f.category === "out-of-bounds" && f.id.includes("custom-oob")));
  });

  it("does not flag overlapping decorative shapes or non-overlapping labels", () => {
    const findings = validateRawGeometry([], [], 800, 500, [
      { id: "s1", kind: "shape", x: 50, y: 50, width: 100, height: 100 },
      { id: "s2", kind: "shape", x: 80, y: 80, width: 100, height: 100 },
      { id: "l1", kind: "label", text: "Q1", x: 50, y: 200, width: 30, height: 12 },
      { id: "l2", kind: "label", text: "Q2", x: 120, y: 200, width: 30, height: 12 },
    ]);
    assert.equal(
      findings.some((f) => f.category === "overlap"),
      false,
    );
  });

  it("detects dense overlapping labels in a compact bar chart", () => {
    const doc = buildSampleDocument("bar");
    doc.series = [
      {
        name: "Dense",
        focal: true,
        values: Array.from({ length: 18 }, (_, i) => ({
          label: `Category-${i + 1}`,
          value: (i + 1) * 5,
        })),
      },
    ];
    const compactProfile = { ...DEFAULT_PROFILES[0], sizePreset: "compact" as const };
    const rendered = renderDiagram(doc, compactProfile);
    const report = validateDiagram(rendered, doc, compactProfile);
    assert.ok(report.findings.some((f) => f.category === "overlap"));
  });

  it("detects container label overflow in customBounds", () => {
    const findings = validateRawGeometry([], [], 800, 500, [
      { id: "box1", kind: "shape", x: 64, y: 64, width: 32, height: 54 },
      {
        id: "lbl1",
        kind: "label",
        text: "Very Long Field Name",
        x: 50,
        y: 78,
        width: 110,
        height: 12,
        containerId: "box1",
      },
    ]);
    assert.ok(findings.some((f) => f.category === "text-overflow"));
  });
});
