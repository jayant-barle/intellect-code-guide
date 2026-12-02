import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detectDiagramIntent, generateDiagramLocally } from "../ai.server.ts";
import { renderAndValidateWithAutoFix } from "../validator.ts";
import { DEFAULT_PROFILES } from "../tokens.ts";

describe("Milestone 5: AI Diagram Intelligence & Local Fallback", () => {
  it("detects appropriate diagram types from natural language prompts", () => {
    const seq = detectDiagramIntent(
      "Give me a sequence of a bearer call with token refresh on 401",
    );
    assert.equal(seq.selectedType, "sequence");

    const quad = detectDiagramIntent("I need a quadrant showing Q2 projects by impact vs effort");
    assert.equal(quad.selectedType, "quadrant");

    const pkt = detectDiagramIntent("Show TCP header packet bitfield at 32-bit offsets");
    assert.equal(pkt.selectedType, "packet-structure");

    const arch = detectDiagramIntent(
      "Architecture of frontend, API gateway, Redis cache, and Postgres",
    );
    assert.equal(arch.selectedType, "architecture");
  });

  it("generates a valid semantic DiagramDocument and passes validation", () => {
    const doc = generateDiagramLocally(
      "Make an architecture diagram: web client, api gateway, redis cache, postgres db",
    );
    assert.equal(doc.type, "architecture");
    assert.ok(doc.nodes.length >= 4);
    assert.ok(doc.edges.length >= 3);
    assert.ok(doc.explanation && doc.explanation.length > 0);

    const { rendered, report } = renderAndValidateWithAutoFix(doc, DEFAULT_PROFILES[0]);
    assert.equal(report.valid, true);
    assert.ok(rendered.svg.includes("Postgres"));
  });
});
