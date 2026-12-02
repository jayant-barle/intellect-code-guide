import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { importDiagram } from "../importers.ts";
import { exportDiagram } from "../exporter.ts";
import { buildSampleDocument } from "../layouts.ts";
import { DEFAULT_PROFILES } from "../tokens.ts";

describe("Milestone 4: Import Adapters", () => {
  it("imports Mermaid flowchart and sequence diagrams while preserving source", () => {
    const src = `flowchart TD
      subgraph Core
        A[API Gateway] -->|JSON| B{Auth Valid?}
      end
      B -->|Yes| C[Postgres DB]`;
    const res = importDiagram("mermaid", src);
    assert.equal(res.ok, true);
    assert.equal(res.preservedSource, src);
    assert.ok(res.document);
    assert.equal(res.document.nodes.length, 3);
    assert.equal(res.document.edges.length, 2);
    assert.equal(res.document.zones.length, 1);

    const seq = importDiagram(
      "mermaid",
      "sequenceDiagram\nClient->>API: GET /users\nAPI-->>Client: 200 OK",
    );
    assert.equal(seq.ok, true);
    assert.equal(seq.document?.type, "sequence");
  });

  it("imports Draw.io XML with semantic node kinds", () => {
    const xml = `<mxfile><diagram><mxGraphModel><root>
      <mxCell id="0"/><mxCell id="1" parent="0"/>
      <mxCell id="n1" value="Web Client" style="rounded=1;" vertex="1" parent="1"/>
      <mxCell id="n2" value="Postgres" style="shape=cylinder;" vertex="1" parent="1"/>
      <mxCell id="e1" value="SQL" edge="1" source="n1" target="n2" parent="1"/>
    </root></mxGraphModel></diagram></mxfile>`;
    const res = importDiagram("drawio", xml);
    assert.equal(res.ok, true);
    assert.equal(res.document?.nodes.length, 2);
    assert.equal(res.document?.nodes[1].kind, "database");
    assert.equal(res.document?.edges.length, 1);
  });

  it("imports Excalidraw JSON scene", () => {
    const json = JSON.stringify({
      elements: [
        { id: "r1", type: "rectangle" },
        { id: "t1", type: "text", containerId: "r1", text: "API Server" },
        { id: "r2", type: "diamond" },
        { id: "t2", type: "text", containerId: "r2", text: "Cache Hit?" },
        {
          id: "a1",
          type: "arrow",
          startBinding: { elementId: "r1" },
          endBinding: { elementId: "r2" },
        },
      ],
    });
    const res = importDiagram("excalidraw", json);
    assert.equal(res.ok, true);
    assert.equal(res.document?.nodes.length, 2);
    assert.equal(res.document?.nodes[1].kind, "decision");
    assert.equal(res.document?.edges.length, 1);
  });

  it("imports PlantUML diagrams and reports clear errors on invalid input", () => {
    const puml = `@startuml
    actor User
    database "Orders DB" as db
    User -> db : Query orders
    @enduml`;
    const res = importDiagram("plantuml", puml);
    assert.equal(res.ok, true);
    assert.equal(res.document?.type, "sequence");
    assert.equal(res.document?.nodes.length, 2);

    const bad = importDiagram("drawio", "<not-drawio/>");
    assert.equal(bad.ok, false);
    assert.ok(bad.errors.length > 0);
  });
});

describe("Milestone 4: Export Service", () => {
  it("exports Standalone HTML, SVG, Block Registry JSON, and valid PDF bytes", () => {
    const doc = buildSampleDocument("architecture");
    const htmlExp = exportDiagram(doc, DEFAULT_PROFILES[0], "html");
    assert.ok(typeof htmlExp.content === "string" && htmlExp.content.includes("<!DOCTYPE html>"));

    const svgExp = exportDiagram(doc, DEFAULT_PROFILES[0], "svg");
    assert.ok(typeof svgExp.content === "string" && svgExp.content.startsWith("<?xml"));

    const jsonExp = exportDiagram(doc, DEFAULT_PROFILES[0], "json");
    const parsed = JSON.parse(String(jsonExp.content));
    assert.equal(parsed.version, "1.0");
    assert.equal(parsed.type, "architecture");

    const pdfExp = exportDiagram(doc, DEFAULT_PROFILES[0], "pdf");
    assert.ok(pdfExp.content instanceof Uint8Array);
    const header = new TextDecoder().decode(pdfExp.content.slice(0, 8));
    assert.equal(header, "%PDF-1.4");
  });
});
