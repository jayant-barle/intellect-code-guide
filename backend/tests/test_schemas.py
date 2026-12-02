"""Schema validation and camelCase wire-compatibility tests."""

from __future__ import annotations

import json

import pytest
from pydantic import ValidationError

from app.models.diagram import (
    AnimationConfig,
    BlockBBox,
    BlockRegistry,
    BlockRegistryBlock,
    BlockRegistryConnection,
    DiagramDocument,
    DiagramEdge,
    DiagramNode,
    DiagramZone,
    LayoutResult,
)
from app.models.profile import DesignProfile


def test_valid_diagram_document_and_defaults() -> None:
    doc = DiagramDocument.model_validate(
        {
            "type": "architecture",
            "title": "API Gateway Topology",
            "nodes": [
                {"id": "client", "label": "Web Client", "kind": "user"},
                {"id": "api", "label": "API Gateway", "kind": "api", "focal": True, "zoneId": "z1"},
                {"id": "db", "label": "Postgres", "kind": "database", "step": 2},
            ],
            "zones": [{"id": "z1", "label": "Edge", "eyebrow": "DMZ", "accent": True}],
            "edges": [
                {"from": "client", "to": "api", "label": "HTTPS", "role": "link"},
                {"from": "api", "to": "db", "label": "SQL", "role": "default"},
            ],
        }
    )

    assert len(doc.nodes) == 3
    assert doc.nodes[1].zone_id == "z1"
    assert len(doc.zones) == 1
    assert len(doc.edges) == 2
    assert doc.edges[0].from_node == "client"
    assert doc.edges[0].style == "solid"
    assert doc.animation.mode == "none"
    assert doc.animation.step_duration_ms == 480
    assert doc.animation.hold_duration_ms == 720


def test_camelcase_serialization_and_roundtrip() -> None:
    payload = {
        "id": "doc-1",
        "type": "packet-structure",
        "title": "TCP Header",
        "nodes": [
            {
                "id": "n1",
                "label": "Header",
                "kind": "service",
                "zoneId": "z-net",
                "metadata": {"rfc": 793, "verified": True},
            }
        ],
        "zones": [{"id": "z-net", "label": "Network", "parentId": "z-root"}],
        "edges": [{"from": "n1", "to": "n1", "role": "muted", "style": "dashed"}],
        "packetFields": [{"name": "Source Port", "bits": 16, "focal": True}],
        "quadrantAxes": {"xLow": "Low", "xHigh": "High", "yLow": "Easy", "yHigh": "Hard"},
        "animation": {"mode": "step", "stepDurationMs": 600, "holdDurationMs": 900},
    }

    doc = DiagramDocument.model_validate(payload)
    dumped = json.loads(doc.model_dump_json(by_alias=True, exclude_none=True))

    assert dumped["nodes"][0]["zoneId"] == "z-net"
    assert dumped["zones"][0]["parentId"] == "z-root"
    assert dumped["edges"][0]["from"] == "n1"
    assert dumped["packetFields"][0]["name"] == "Source Port"
    assert dumped["quadrantAxes"]["xLow"] == "Low"
    assert dumped["animation"]["stepDurationMs"] == 600
    assert dumped["animation"]["holdDurationMs"] == 900

    reloaded = DiagramDocument.model_validate_json(
        doc.model_dump_json(by_alias=True, exclude_none=True)
    )
    assert reloaded == doc


def test_invalid_diagram_documents_rejected() -> None:
    with pytest.raises(ValidationError):
        DiagramDocument.model_validate({"type": "unknown-type", "title": "Bad"})

    with pytest.raises(ValidationError):
        DiagramDocument.model_validate({"type": "architecture", "title": ""})

    with pytest.raises(ValidationError):
        DiagramNode.model_validate({"id": "n1", "label": "Step", "step": 13})

    with pytest.raises(ValidationError):
        DiagramEdge.model_validate({"from": "", "to": "n2"})

    with pytest.raises(ValidationError):
        AnimationConfig.model_validate({"mode": "reveal", "stepDurationMs": 50})

    with pytest.raises(ValidationError):
        DiagramZone.model_validate({"id": "", "label": "Zone"})


def test_layout_result_and_profile_camelcase() -> None:
    profile = DesignProfile.model_validate(
        {
            "id": "custom-1",
            "name": "Custom",
            "skin": "pylens",
            "theme": "dark",
            "customAccent": "#22c55e",
            "sizePreset": "wide",
            "detailPreset": "detailed",
            "dottedPaper": True,
            "projectName": "PyLens",
        }
    )
    dumped_profile = profile.model_dump(by_alias=True, exclude_none=True)
    assert dumped_profile["customAccent"] == "#22c55e"
    assert dumped_profile["sizePreset"] == "wide"
    assert dumped_profile["detailPreset"] == "detailed"
    assert dumped_profile["dottedPaper"] is True
    assert dumped_profile["projectName"] == "PyLens"

    layout = LayoutResult(
        width=1040,
        height=640,
        nodes=[],
        zones=[],
        edges=[],
        custom_svg="",
        block_registry=BlockRegistry(
            diagram_id="d1",
            type="architecture",
            title="Test",
            width=1040,
            height=640,
            blocks=[
                BlockRegistryBlock(
                    id="b1",
                    kind="service",
                    label="API",
                    bbox=BlockBBox(x=10, y=20, width=100, height=50),
                )
            ],
            connections=[BlockRegistryConnection(id="e1", from_node="b1", to="b1", role="default")],
        ),
    )
    dumped_layout = layout.model_dump(by_alias=True, exclude_none=True)
    assert dumped_layout["customSvg"] == ""
    assert dumped_layout["blockRegistry"]["diagramId"] == "d1"
    assert dumped_layout["blockRegistry"]["connections"][0]["from"] == "b1"
