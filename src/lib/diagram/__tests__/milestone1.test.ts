import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DIAGRAM_TYPE_IDS, diagramDocumentSchema } from "../types.ts";
import {
  ALL_DIAGRAM_TYPES,
  DIAGRAM_TYPE_REGISTRY,
  getDiagramType,
  searchDiagramTypes,
} from "../registry.ts";
import {
  DEFAULT_PROFILES,
  contrastRatio,
  ensureContrastAccent,
  parseDesignProfile,
  resolveTokens,
  serializeDesignProfile,
} from "../tokens.ts";

describe("Milestone 1: Diagram Type Registry & Schemas", () => {
  it("contains all 54 unique diagram types", () => {
    assert.equal(DIAGRAM_TYPE_IDS.length, 54);
    assert.equal(ALL_DIAGRAM_TYPES.length, 54);
    assert.equal(new Set(DIAGRAM_TYPE_IDS).size, 54);
    for (const id of DIAGRAM_TYPE_IDS) {
      const meta = getDiagramType(id);
      assert.equal(meta.id, id);
      assert.ok(meta.name.length > 0);
      assert.ok(meta.layoutFamily.length > 0);
      assert.ok(DIAGRAM_TYPE_REGISTRY[id]);
    }
  });

  it("searches diagram types by keyword and name", () => {
    const seq = searchDiagramTypes("sequence");
    assert.ok(seq.some((t) => t.id === "sequence"));
    const bit = searchDiagramTypes("bitfield");
    assert.ok(bit.some((t) => t.id === "packet-structure"));
  });

  it("validates a DiagramDocument via Zod schema", () => {
    const doc = diagramDocumentSchema.parse({
      type: "architecture",
      title: "API Gateway Topology",
      nodes: [
        { id: "client", label: "Web Client", kind: "user" },
        { id: "api", label: "API Gateway", kind: "api", focal: true },
        { id: "db", label: "Postgres", kind: "database" },
      ],
      edges: [
        { from: "client", to: "api", label: "HTTPS", role: "link" },
        { from: "api", to: "db", label: "SQL", role: "default" },
      ],
    });
    assert.equal(doc.nodes.length, 3);
    assert.equal(doc.edges.length, 2);
    assert.equal(doc.animation.mode, "none");
  });
});

describe("Milestone 1: Design Tokens & WCAG Contrast", () => {
  it("ensures all default profiles clear 4.5:1 contrast for ink, muted, soft, accent, and link", () => {
    for (const profile of DEFAULT_PROFILES) {
      const tokens = resolveTokens(profile);
      for (const role of ["ink", "muted", "soft", "accent", "link"] as const) {
        const ratio = contrastRatio(tokens[role], tokens.paper);
        assert.ok(
          ratio >= 4.5,
          `Profile ${profile.id} role ${role} (${tokens[role]} on ${tokens.paper}) contrast ${ratio.toFixed(2)} < 4.5`,
        );
      }
    }
  });

  it("auto-adjusts low-contrast custom accent colors to meet 4.5:1", () => {
    const lightAdjusted = ensureContrastAccent("#ffaa88", "#f5f5f5", false);
    assert.ok(contrastRatio(lightAdjusted, "#f5f5f5") >= 4.5);

    const darkAdjusted = ensureContrastAccent("#223344", "#17191f", true);
    assert.ok(contrastRatio(darkAdjusted, "#17191f") >= 4.5);
  });

  it("serializes and parses design profiles round-trip", () => {
    const raw = serializeDesignProfile(DEFAULT_PROFILES[0]);
    const parsed = parseDesignProfile(raw);
    assert.deepEqual(parsed, DEFAULT_PROFILES[0]);
  });
});
