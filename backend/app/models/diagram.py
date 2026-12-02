"""Pydantic v2 data models ported 1:1 from src/lib/diagram/types.ts."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

DIAGRAM_TYPE_IDS: tuple[str, ...] = (
    "architecture",
    "architecture-delta",
    "it-state",
    "flowchart",
    "sequence",
    "state",
    "er",
    "steps",
    "timeline",
    "git-graph",
    "swimlane",
    "quadrant",
    "radar",
    "polar",
    "loop",
    "nested",
    "tree",
    "org-chart",
    "layers",
    "exploded",
    "axonometric-plan",
    "venn",
    "pyramid",
    "bar",
    "waterfall",
    "treemap",
    "heatmap",
    "line",
    "gantt",
    "scatter",
    "high-level",
    "process",
    "medallion",
    "data-flow",
    "dp-integration",
    "dp-security-matrix",
    "sankey",
    "fishbone",
    "wardley",
    "kanban",
    "journey",
    "service-blueprint",
    "deployment",
    "dependency",
    "uml-class",
    "story-map",
    "db-schema",
    "sbgn",
    "requirement-traceability",
    "event-modeling",
    "unit-grid",
    "schedule-network",
    "packet-structure",
    "procedure-chart",
)

DiagramTypeId = Literal[
    "architecture",
    "architecture-delta",
    "it-state",
    "flowchart",
    "sequence",
    "state",
    "er",
    "steps",
    "timeline",
    "git-graph",
    "swimlane",
    "quadrant",
    "radar",
    "polar",
    "loop",
    "nested",
    "tree",
    "org-chart",
    "layers",
    "exploded",
    "axonometric-plan",
    "venn",
    "pyramid",
    "bar",
    "waterfall",
    "treemap",
    "heatmap",
    "line",
    "gantt",
    "scatter",
    "high-level",
    "process",
    "medallion",
    "data-flow",
    "dp-integration",
    "dp-security-matrix",
    "sankey",
    "fishbone",
    "wardley",
    "kanban",
    "journey",
    "service-blueprint",
    "deployment",
    "dependency",
    "uml-class",
    "story-map",
    "db-schema",
    "sbgn",
    "requirement-traceability",
    "event-modeling",
    "unit-grid",
    "schedule-network",
    "packet-structure",
    "procedure-chart",
]

DIAGRAM_CATEGORIES: tuple[str, ...] = (
    "architecture-system",
    "behavior-flow",
    "data-modeling",
    "charts-quantitative",
    "planning-product",
    "hierarchy-structure",
    "specialized-engineering",
)

DiagramCategory = Literal[
    "architecture-system",
    "behavior-flow",
    "data-modeling",
    "charts-quantitative",
    "planning-product",
    "hierarchy-structure",
    "specialized-engineering",
]

LAYOUT_FAMILIES: tuple[str, ...] = (
    "topology",
    "delta",
    "flowchart",
    "sequence",
    "state-machine",
    "entity-schema",
    "steps-process",
    "timeline-gantt",
    "swimlane-blueprint",
    "hierarchy-tree",
    "layers-medallion",
    "matrix-grid",
    "cartesian-chart",
    "radial-chart",
    "sankey-flow",
    "board-map",
    "axonometric",
    "packet-bitfield",
    "venn-pyramid",
)

LayoutFamily = Literal[
    "topology",
    "delta",
    "flowchart",
    "sequence",
    "state-machine",
    "entity-schema",
    "steps-process",
    "timeline-gantt",
    "swimlane-blueprint",
    "hierarchy-tree",
    "layers-medallion",
    "matrix-grid",
    "cartesian-chart",
    "radial-chart",
    "sankey-flow",
    "board-map",
    "axonometric",
    "packet-bitfield",
    "venn-pyramid",
]

NODE_KINDS: tuple[str, ...] = (
    "service",
    "database",
    "api",
    "user",
    "server",
    "external",
    "queue",
    "cache",
    "storage",
    "decision",
    "process",
    "state",
    "terminal",
    "actor",
    "class",
    "table",
    "zone",
    "note",
)

NodeKind = Literal[
    "service",
    "database",
    "api",
    "user",
    "server",
    "external",
    "queue",
    "cache",
    "storage",
    "decision",
    "process",
    "state",
    "terminal",
    "actor",
    "class",
    "table",
    "zone",
    "note",
]

EDGE_ROLES: tuple[str, ...] = ("default", "accent", "link", "muted", "danger")
EdgeRole = Literal["default", "accent", "link", "muted", "danger"]

EDGE_STYLES: tuple[str, ...] = ("solid", "dashed", "dotted")
EdgeStyle = Literal["solid", "dashed", "dotted"]

ANIMATION_MODES: tuple[str, ...] = ("none", "reveal", "step", "loop")
AnimationMode = Literal["none", "reveal", "step", "loop"]

SIZE_PRESETS: tuple[str, ...] = ("compact", "standard", "wide", "presentation")
SizePreset = Literal["compact", "standard", "wide", "presentation"]

DETAIL_PRESETS: tuple[str, ...] = ("overview", "balanced", "detailed")
DetailPreset = Literal["overview", "balanced", "detailed"]

NodeStatus = Literal["normal", "added", "removed", "changed", "blocked", "active"]
NodeShape = Literal["rect", "diamond", "pill", "cylinder", "circle", "actor"]


class CamelModel(BaseModel):
    """Base model preserving camelCase JSON wire compatibility."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class DiagramNode(CamelModel):
    id: str = Field(min_length=1)
    label: str = Field(min_length=1)
    sublabel: str | None = None
    kind: NodeKind = "service"
    zone_id: str | None = None
    focal: bool | None = None
    badge: str | None = None
    status: NodeStatus | None = None
    fields: list[str] | None = None
    methods: list[str] | None = None
    value: float | None = None
    x: float | None = None
    y: float | None = None
    step: int | None = Field(default=None, ge=1, le=12)
    metadata: dict[str, str | int | float | bool] | None = None


class DiagramZone(CamelModel):
    id: str = Field(min_length=1)
    label: str = Field(min_length=1)
    eyebrow: str | None = None
    parent_id: str | None = None
    accent: bool | None = None


class DiagramEdge(CamelModel):
    id: str | None = None
    from_node: str = Field(alias="from", min_length=1)
    to: str = Field(min_length=1)
    label: str | None = None
    role: EdgeRole = "default"
    style: EdgeStyle = "solid"
    bidirectional: bool | None = None
    step: int | None = Field(default=None, ge=1, le=12)
    value: float | None = None


class DiagramSeriesValue(CamelModel):
    label: str
    value: float
    y: float | None = None
    size: float | None = None


class DiagramSeries(CamelModel):
    name: str = Field(min_length=1)
    focal: bool | None = None
    values: list[DiagramSeriesValue]


class DiagramPacketField(CamelModel):
    name: str = Field(min_length=1)
    bits: int = Field(ge=1)
    description: str | None = None
    focal: bool | None = None


class AnimationConfig(CamelModel):
    mode: AnimationMode = "none"
    step_duration_ms: int = Field(default=480, ge=100, le=2000)
    hold_duration_ms: int = Field(default=720, ge=150, le=3000)


class MatrixData(CamelModel):
    rows: list[str]
    cols: list[str]
    cells: list[list[float | str]]


class QuadrantAxes(CamelModel):
    x_low: str
    x_high: str
    y_low: str
    y_high: str


class DiagramDocument(CamelModel):
    id: str | None = None
    type: DiagramTypeId
    variant: str | None = None
    title: str = Field(min_length=1)
    subtitle: str | None = None
    eyebrow: str | None = None
    callout: str | None = None
    explanation: str | None = None
    nodes: list[DiagramNode] = Field(default_factory=list)
    zones: list[DiagramZone] = Field(default_factory=list)
    edges: list[DiagramEdge] = Field(default_factory=list)
    series: list[DiagramSeries] = Field(default_factory=list)
    categories: list[str] = Field(default_factory=list)
    packet_fields: list[DiagramPacketField] = Field(default_factory=list)
    matrix: MatrixData | None = None
    quadrant_axes: QuadrantAxes | None = None
    animation: AnimationConfig = Field(default_factory=AnimationConfig)


class PositionedRect(CamelModel):
    id: str
    label: str
    sublabel: str | None = None
    kind: NodeKind
    x: float
    y: float
    width: float
    height: float
    zone_id: str | None = None
    focal: bool | None = None
    badge: str | None = None
    status: NodeStatus | None = None
    fields: list[str] | None = None
    methods: list[str] | None = None
    step: int | None = None
    shape: NodeShape | None = None


class PositionedZone(CamelModel):
    id: str
    label: str
    eyebrow: str | None = None
    x: float
    y: float
    width: float
    height: float
    accent: bool | None = None


class PositionedLabelMask(CamelModel):
    id: str
    text: str
    x: float
    y: float
    width: float
    height: float
    edge_id: str


class Point2D(CamelModel):
    x: float
    y: float


class PositionedEdge(CamelModel):
    id: str
    from_node: str = Field(alias="from")
    to: str
    points: list[Point2D]
    path_d: str
    label: str | None = None
    label_mask: PositionedLabelMask | None = None
    role: EdgeRole
    style: EdgeStyle
    bidirectional: bool | None = None
    step: int | None = None


class CustomGeometryItem(CamelModel):
    id: str
    kind: Literal["label", "shape"]
    text: str | None = None
    x: float
    y: float
    width: float
    height: float
    container_id: str | None = None


class BlockBBox(CamelModel):
    x: float
    y: float
    width: float
    height: float


class BlockRegistryBlock(CamelModel):
    id: str
    kind: str
    label: str
    sublabel: str | None = None
    bbox: BlockBBox
    zone_id: str | None = None


class BlockRegistryConnection(CamelModel):
    id: str
    from_node: str = Field(alias="from")
    to: str
    label: str | None = None
    role: EdgeRole


class BlockRegistry(CamelModel):
    version: Literal["1.0"] = "1.0"
    diagram_id: str
    type: DiagramTypeId
    title: str
    width: float
    height: float
    blocks: list[BlockRegistryBlock]
    connections: list[BlockRegistryConnection]


class LayoutResult(CamelModel):
    width: float
    height: float
    nodes: list[PositionedRect]
    zones: list[PositionedZone]
    edges: list[PositionedEdge]
    custom_svg: str
    custom_bounds: list[CustomGeometryItem] | None = None
    block_registry: BlockRegistry
