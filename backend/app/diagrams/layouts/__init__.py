"""Layout dispatcher and sample document builder across all 19 families and 54 types."""

from __future__ import annotations

from app.diagrams.layouts.charts import (
    layout_cartesian_chart,
    layout_matrix_grid,
    layout_radial_chart,
)
from app.diagrams.layouts.graph import (
    build_block_registry,
    layout_graph_family,
    layout_layers_medallion,
    layout_sankey,
    layout_sequence,
)
from app.diagrams.layouts.specialized import (
    layout_axonometric,
    layout_packet_bitfield,
    layout_venn_pyramid,
)
from app.diagrams.registry import get_diagram_type
from app.diagrams.tokens import SIZE_DIMENSIONS
from app.models.diagram import (
    AnimationConfig,
    DiagramDocument,
    DiagramEdge,
    DiagramNode,
    DiagramPacketField,
    DiagramSeries,
    DiagramSeriesValue,
    DiagramTypeId,
    DiagramZone,
    LayoutResult,
)
from app.models.profile import DesignProfile, DesignTokens, TypographyTokens


def compute_diagram_layout(
    doc: DiagramDocument,
    profile: DesignProfile,
    tokens: DesignTokens,
    typo: TypographyTokens,
) -> LayoutResult:
    meta = get_diagram_type(doc.type)
    dims = SIZE_DIMENSIONS[profile.size_preset]
    width, height = dims["width"], dims["height"]

    family = meta.layout_family
    if family == "sequence":
        return layout_sequence(doc, width, height, tokens, typo)
    if family == "layers-medallion":
        return layout_layers_medallion(doc, width, height, tokens, typo)
    if family == "cartesian-chart":
        return layout_cartesian_chart(doc, width, height, tokens, typo)
    if family == "radial-chart":
        return layout_radial_chart(doc, width, height, tokens, typo)
    if family == "matrix-grid":
        return layout_matrix_grid(doc, width, height, tokens, typo)
    if family == "packet-bitfield":
        return layout_packet_bitfield(doc, width, height, tokens, typo)
    if family == "venn-pyramid":
        return layout_venn_pyramid(doc, width, height, tokens, typo)
    if family == "sankey-flow":
        return layout_sankey(doc, width, height, tokens, typo)
    if family == "axonometric":
        return layout_axonometric(doc, width, height, tokens, typo)
    if family == "state-machine":
        return layout_graph_family(doc, width, height, True, "pill")
    if family in ("flowchart", "hierarchy-tree"):
        return layout_graph_family(doc, width, height, False)
    return layout_graph_family(doc, width, height, True)


def build_sample_document(type_id: DiagramTypeId) -> DiagramDocument:
    meta = get_diagram_type(type_id)
    default_anim = AnimationConfig(mode="none", step_duration_ms=480, hold_duration_ms=720)

    if type_id == "sequence":
        return DiagramDocument(
            type="sequence",
            title="Bearer Token Refresh Flow",
            subtitle="OAuth2 access + refresh handshake",
            nodes=[
                DiagramNode(id="client", label="Web Client", kind="user"),
                DiagramNode(id="api", label="API Gateway", kind="api", focal=True),
                DiagramNode(id="auth", label="Auth Server", kind="server"),
            ],
            edges=[
                DiagramEdge(
                    from_node="client",
                    to="api",
                    label="GET /data (expired JWT)",
                    role="link",
                    style="solid",
                ),
                DiagramEdge(
                    from_node="api",
                    to="client",
                    label="401 Unauthorized",
                    role="danger",
                    style="dashed",
                ),
                DiagramEdge(
                    from_node="client",
                    to="auth",
                    label="POST /oauth/token",
                    role="accent",
                    style="solid",
                ),
                DiagramEdge(
                    from_node="auth",
                    to="client",
                    label="200 OK (new JWT)",
                    role="accent",
                    style="dashed",
                ),
                DiagramEdge(
                    from_node="client",
                    to="api",
                    label="Retry GET /data",
                    role="link",
                    style="solid",
                ),
            ],
            animation=default_anim,
        )

    if type_id == "packet-structure":
        return DiagramDocument(
            type="packet-structure",
            title="IPv4 Header Bitfield",
            subtitle="32-bit aligned wire layout",
            packet_fields=[
                DiagramPacketField(name="Version", bits=4),
                DiagramPacketField(name="IHL", bits=4),
                DiagramPacketField(name="DSCP/ECN", bits=8),
                DiagramPacketField(name="Total Length", bits=16, focal=True),
                DiagramPacketField(name="Identification", bits=16),
                DiagramPacketField(name="Flags", bits=3),
                DiagramPacketField(name="Fragment Offset", bits=13),
            ],
            animation=default_anim,
        )

    if type_id in ("db-schema", "er", "uml-class"):
        kind = "class" if type_id == "uml-class" else "table"
        return DiagramDocument(
            type=type_id,
            title=f"{meta.name} Example",
            subtitle=meta.description,
            nodes=[
                DiagramNode(
                    id="users",
                    label="Users",
                    kind=kind,
                    fields=["id: uuid PK", "email: text UNIQUE", "role: text"],
                    methods=["authenticate()", "rotateKey()"] if type_id == "uml-class" else None,
                ),
                DiagramNode(
                    id="analyses",
                    label="Analyses",
                    kind=kind,
                    focal=True,
                    fields=["id: uuid PK", "user_id: uuid FK", "code_hash: text"],
                    methods=["run()", "exportSvg()"] if type_id == "uml-class" else None,
                ),
            ],
            edges=[
                DiagramEdge(
                    from_node="users",
                    to="analyses",
                    label="1 : N",
                    role="accent",
                    style="solid",
                )
            ],
            animation=default_anim,
        )

    return DiagramDocument(
        type=type_id,
        title=f"{meta.name} — PyLens Sample",
        subtitle=meta.description,
        nodes=[
            DiagramNode(
                id="src",
                label="Client Input",
                sublabel="HTTPS / JSON",
                kind="user",
                zone_id="edge",
                step=1,
            ),
            DiagramNode(
                id="core",
                label="Core Engine",
                sublabel="Deterministic",
                kind="api",
                focal=True,
                zone_id="core",
                step=2,
            ),
            DiagramNode(
                id="cache",
                label="Redis Cache",
                sublabel="Sub-ms TTL",
                kind="cache",
                zone_id="core",
                step=3,
            ),
            DiagramNode(
                id="store",
                label="Postgres Store",
                sublabel="Supabase RLS",
                kind="database",
                zone_id="data",
                step=4,
            ),
        ],
        zones=[DiagramZone(id="core", label="Application Core", eyebrow="RUNTIME", accent=True)],
        edges=[
            DiagramEdge(
                from_node="src", to="core", label="Request", role="link", style="solid", step=1
            ),
            DiagramEdge(
                from_node="core", to="cache", label="Lookup", role="accent", style="solid", step=2
            ),
            DiagramEdge(
                from_node="core",
                to="store",
                label="Persist",
                role="default",
                style="dashed",
                step=3,
            ),
        ],
        series=[
            DiagramSeries(
                name="Baseline",
                focal=True,
                values=[
                    DiagramSeriesValue(label="Q1", value=42),
                    DiagramSeriesValue(label="Q2", value=68),
                    DiagramSeriesValue(label="Q3", value=84),
                    DiagramSeriesValue(label="Q4", value=95),
                ],
            )
        ],
        categories=["Latency", "Throughput", "Reliability", "Security", "DX"],
        animation=default_anim,
    )


__all__ = ["build_block_registry", "build_sample_document", "compute_diagram_layout"]
