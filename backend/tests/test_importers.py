"""Phase 4 tests for Mermaid, Draw.io XML, Excalidraw JSON, and PlantUML importers."""

from __future__ import annotations

import json

from app.diagrams.importers import import_diagram
from app.diagrams.tokens import DEFAULT_PROFILES
from app.diagrams.validator import render_and_validate_with_auto_fix


def test_imports_mermaid_flowchart_and_sequence() -> None:
    src = (
        "flowchart TD\n"
        "  subgraph Core\n"
        "    A[API Gateway] -->|JSON| B{Auth Valid?}\n"
        "  end\n"
        "  B -->|Yes| C[Postgres DB]"
    )
    res = import_diagram("mermaid", src)
    assert res.ok is True
    assert res.preserved_source == src
    assert res.document is not None
    assert len(res.document.nodes) == 3
    assert len(res.document.edges) == 2
    assert len(res.document.zones) == 1

    seq = import_diagram(
        "mermaid",
        "sequenceDiagram\nClient->>API: GET /users\nAPI-->>Client: 200 OK",
    )
    assert seq.ok is True
    assert seq.document is not None
    assert seq.document.type == "sequence"


def test_imports_drawio_semantic_kinds_zones_entities_and_wrappers() -> None:
    xml = (
        "<mxfile><diagram><mxGraphModel><root>"
        '<mxCell id="0"/><mxCell id="1" parent="0"/>'
        '<mxCell id="n1" value="Client" style="shape=umlActor;" vertex="1" parent="1">'
        '<mxGeometry x="20" y="40" width="80" height="60" as="geometry"/></mxCell>'
        '<mxCell id="n2" value="Postgres" style="shape=cylinder;" vertex="1" parent="1">'
        '<mxGeometry x="240" y="40" width="100" height="60" as="geometry"/></mxCell>'
        '<mxCell id="e1" value="SQL" style="dashed=1;" '
        'edge="1" source="n1" target="n2" parent="1"/>'
        "</root></mxGraphModel></diagram></mxfile>"
    )
    res = import_diagram("drawio", xml)
    assert res.ok is True
    assert res.document is not None
    assert len(res.document.nodes) == 2
    assert res.document.nodes[0].kind == "user"
    assert res.document.nodes[1].kind == "database"
    assert len(res.document.edges) == 1
    assert res.document.edges[0].style == "dashed"
    assert render_and_validate_with_auto_fix(res.document, DEFAULT_PROFILES[0]).report.valid

    grouped = (
        "<mxGraphModel><root>"
        '<mxCell id="0"/><mxCell id="1" parent="0"/>'
        '<mxCell id="g1" value="VPC Core" style="swimlane;" vertex="1" parent="1"/>'
        '<mxCell id="s1" value="API Service" vertex="1" parent="g1"/>'
        '<mxCell id="s2" value="Worker" vertex="1" parent="g1"/>'
        '<mxCell id="e1" edge="1" source="s1" target="s2" parent="g1"/>'
        "</root></mxGraphModel>"
    )
    g_res = import_diagram("drawio", grouped)
    assert g_res.ok is True
    assert g_res.document is not None
    assert len(g_res.document.zones) == 1
    assert g_res.document.zones[0].id == "g1"
    assert g_res.document.nodes[0].zone_id == "g1"

    escaped = (
        "<mxfile><diagram><mxGraphModel><root>"
        '<mxCell id="0"/><mxCell id="1" parent="0"/>'
        '<mxCell id="a" value="&lt;b&gt;Auth &amp;amp; Gateway&lt;/b&gt;'
        '&lt;script&gt;alert(1)&lt;/script&gt;" style="meta=x>y;" vertex="1" parent="1"/>'
        '<mxCell id="b" value="Latency &lt; 50ms &amp;gt; 10ms" vertex="1" parent="1"/>'
        '<mxCell id="e1" value="A &gt; B" edge="1" source="a" target="b" parent="1"/>'
        "</root></mxGraphModel></diagram></mxfile>"
    )
    e_res = import_diagram("drawio", escaped)
    assert e_res.ok is True
    assert e_res.document is not None
    assert e_res.document.nodes[0].label == "Auth & Gateway"
    assert "script" not in e_res.document.nodes[0].label
    assert e_res.document.edges[0].label == "A > B"

    wrapped = (
        "<mxfile><diagram><mxGraphModel><root>"
        '<mxCell id="0"/><mxCell id="1" parent="0"/>'
        '<object id="obj1" label="Wrapped Service"><mxCell vertex="1" parent="1"/></object>'
        "</root></mxGraphModel></diagram></mxfile>"
    )
    w_res = import_diagram("drawio", wrapped)
    assert w_res.ok is True
    assert w_res.document is not None
    assert w_res.document.nodes[0].id == "obj1"
    assert w_res.document.nodes[0].label == "Wrapped Service"


def test_drawio_rejects_xxe_compressed_malformed_and_warns_dangling() -> None:
    xxe = (
        '<?xml version="1.0"?>'
        '<!DOCTYPE foo [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]>'
        '<mxGraphModel><root><mxCell id="n1" value="&xxe;" vertex="1" parent="1"/>'
        "</root></mxGraphModel>"
    )
    xxe_res = import_diagram("drawio", xxe)
    assert xxe_res.ok is False
    assert "XXE" in xxe_res.errors[0]

    comp_res = import_diagram(
        "drawio", '<mxfile><diagram id="d1">eJzLSM3JyQcAAscB</diagram></mxfile>'
    )
    assert comp_res.ok is False
    assert "Compressed Draw.io" in comp_res.errors[0]

    malformed = import_diagram("drawio", "<mxfile><diagram><mxCell id='a'></mxfile>")
    assert malformed.ok is False
    assert "Malformed Draw.io XML" in malformed.errors[0]

    dangling = import_diagram(
        "drawio",
        '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>'
        '<mxCell id="n1" value="Only Node" vertex="1" parent="1"/>'
        '<mxCell id="e1" edge="1" source="n1" target="missing" parent="1"/>'
        "</root></mxGraphModel>",
    )
    assert dangling.ok is True
    assert dangling.document is not None
    assert len(dangling.document.edges) == 0
    assert any("missing node" in w for w in dangling.warnings)


def test_imports_excalidraw_and_plantuml() -> None:
    ex_json = json.dumps(
        {
            "elements": [
                {"id": "r1", "type": "rectangle"},
                {"id": "t1", "type": "text", "containerId": "r1", "text": "API Server"},
                {"id": "r2", "type": "diamond"},
                {"id": "t2", "type": "text", "containerId": "r2", "text": "Cache Hit?"},
                {"id": "gone", "type": "rectangle", "isDeleted": True},
                {
                    "id": "a1",
                    "type": "arrow",
                    "startBinding": {"elementId": "r1"},
                    "endBinding": {"elementId": "r2"},
                },
            ]
        }
    )
    ex_res = import_diagram("excalidraw", ex_json)
    assert ex_res.ok is True
    assert ex_res.document is not None
    assert len(ex_res.document.nodes) == 2
    assert ex_res.document.nodes[1].kind == "decision"
    assert len(ex_res.document.edges) == 1

    puml = '@startuml\nactor User\ndatabase "Orders DB" as db\nUser -> db : Query orders\n@enduml'
    pu_res = import_diagram("plantuml", puml)
    assert pu_res.ok is True
    assert pu_res.document is not None
    assert pu_res.document.type == "sequence"
    assert len(pu_res.document.nodes) == 2
