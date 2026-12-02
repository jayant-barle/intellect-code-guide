import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { importDiagram } from "../importers.ts";
import { renderAndValidateWithAutoFix } from "../validator.ts";
import { DEFAULT_PROFILES } from "../tokens.ts";

describe("TASK 03: Structural Draw.io XML Importer", () => {
  it("1. imports a basic Draw.io diagram with nodes and edges", () => {
    const xml = `<mxfile><diagram><mxGraphModel><root>
      <mxCell id="0"/><mxCell id="1" parent="0"/>
      <mxCell id="n1" value="Client" style="shape=umlActor;" vertex="1" parent="1"><mxGeometry x="20" y="40" width="80" height="60" as="geometry"/></mxCell>
      <mxCell id="n2" value="Postgres" style="shape=cylinder;" vertex="1" parent="1"><mxGeometry x="240" y="40" width="100" height="60" as="geometry"/></mxCell>
      <mxCell id="e1" value="SQL" style="dashed=1;" edge="1" source="n1" target="n2" parent="1"/>
    </root></mxGraphModel></diagram></mxfile>`;

    const res = importDiagram("drawio", xml);
    assert.equal(res.ok, true);
    assert.equal(res.document?.nodes.length, 2);
    assert.equal(res.document?.nodes[0].kind, "user");
    assert.equal(res.document?.nodes[1].kind, "database");
    assert.equal(res.document?.edges.length, 1);
    assert.equal(res.document?.edges[0].style, "dashed");

    const validated = renderAndValidateWithAutoFix(res.document!, DEFAULT_PROFILES[0]);
    assert.equal(validated.report.valid, true);
  });

  it("2. imports nested/grouped cells into zones", () => {
    const xml = `<mxGraphModel><root>
      <mxCell id="0"/><mxCell id="1" parent="0"/>
      <mxCell id="g1" value="VPC Core" style="swimlane;" vertex="1" parent="1"/>
      <mxCell id="s1" value="API Service" vertex="1" parent="g1"/>
      <mxCell id="s2" value="Worker" vertex="1" parent="g1"/>
      <mxCell id="e1" edge="1" source="s1" target="s2" parent="g1"/>
    </root></mxGraphModel>`;

    const res = importDiagram("drawio", xml);
    assert.equal(res.ok, true);
    assert.equal(res.document?.zones.length, 1);
    assert.equal(res.document?.zones[0].id, "g1");
    assert.equal(res.document?.nodes.length, 2);
    assert.equal(res.document?.nodes[0].zoneId, "g1");
    assert.equal(res.document?.edges.length, 1);
  });

  it("3-5. handles '>' in attributes, XML entities, HTML markup, and strips scripts", () => {
    const xml = `<mxfile><diagram><mxGraphModel><root>
      <mxCell id="0"/><mxCell id="1" parent="0"/>
      <mxCell id="a" value="&lt;b&gt;Auth &amp;amp; Gateway&lt;/b&gt;&lt;script&gt;alert(1)&lt;/script&gt;" style="meta=x>y;" vertex="1" parent="1"/>
      <mxCell id="b" value="Latency &lt; 50ms &amp;gt; 10ms" vertex="1" parent="1"/>
      <mxCell id="e1" value="A &gt; B" edge="1" source="a" target="b" parent="1"/>
    </root></mxGraphModel></diagram></mxfile>`;

    const res = importDiagram("drawio", xml);
    assert.equal(res.ok, true);
    assert.equal(res.document?.nodes[0].label, "Auth & Gateway");
    assert.ok(!res.document?.nodes[0].label.includes("script"));
    assert.equal(res.document?.edges[0].label, "A > B");
  });

  it("6. handles missing optional mxGeometry and <object> wrappers", () => {
    const xml = `<mxfile><diagram><mxGraphModel><root>
      <mxCell id="0"/><mxCell id="1" parent="0"/>
      <object id="obj1" label="Wrapped Service">
        <mxCell vertex="1" parent="1"/>
      </object>
    </root></mxGraphModel></diagram></mxfile>`;

    const res = importDiagram("drawio", xml);
    assert.equal(res.ok, true);
    assert.equal(res.document?.nodes[0].id, "obj1");
    assert.equal(res.document?.nodes[0].label, "Wrapped Service");
  });

  it("7-9. rejects malformed XML, empty diagrams, and warns on invalid edge refs", () => {
    const malformed = importDiagram("drawio", "<mxfile><diagram><mxCell id='a'></mxfile>");
    assert.equal(malformed.ok, false);
    assert.ok(malformed.errors[0].includes("Malformed Draw.io XML"));

    const empty = importDiagram(
      "drawio",
      `<mxfile><diagram><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>`,
    );
    assert.equal(empty.ok, false);
    assert.ok(empty.errors[0].includes("No vertex <mxCell>"));

    const danglingEdge = importDiagram(
      "drawio",
      `<mxGraphModel><root>
        <mxCell id="0"/><mxCell id="1" parent="0"/>
        <mxCell id="n1" value="Only Node" vertex="1" parent="1"/>
        <mxCell id="e1" edge="1" source="n1" target="missing" parent="1"/>
      </root></mxGraphModel>`,
    );
    assert.equal(danglingEdge.ok, true);
    assert.equal(danglingEdge.document?.edges.length, 0);
    assert.ok(danglingEdge.warnings.some((w) => w.includes("missing node")));
  });

  it("10. blocks XXE DOCTYPE/ENTITY declarations and rejects compressed diagram payloads cleanly", () => {
    const xxe = `<?xml version="1.0"?>
    <!DOCTYPE foo [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]>
    <mxGraphModel><root><mxCell id="n1" value="&xxe;" vertex="1" parent="1"/></root></mxGraphModel>`;
    const xxeRes = importDiagram("drawio", xxe);
    assert.equal(xxeRes.ok, false);
    assert.ok(xxeRes.errors[0].includes("XXE"));

    const compressed = `<mxfile><diagram id="d1">eJzLSM3JyQcAAscB</diagram></mxfile>`;
    const compRes = importDiagram("drawio", compressed);
    assert.equal(compRes.ok, false);
    assert.ok(compRes.errors[0].includes("Compressed Draw.io"));
  });
});
