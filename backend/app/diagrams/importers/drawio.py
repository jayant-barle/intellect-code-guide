"""Structural Draw.io XML importer with defusedxml and XXE rejection."""

from __future__ import annotations

import math
import re
from dataclasses import dataclass
from xml.etree.ElementTree import Element, ParseError

from defusedxml import ElementTree as DefusedET
from defusedxml.common import DefusedXmlException

from app.diagrams.importers.common import ImportResult, infer_kind_from_label
from app.models.diagram import (
    DiagramDocument,
    DiagramEdge,
    DiagramNode,
    DiagramZone,
    NodeKind,
)

_XXE_DECL_RE = re.compile(r"<!DOCTYPE\b|<!ENTITY\b", re.IGNORECASE)
_DEC_ENTITY_RE = re.compile(r"&#(\d+);")
_HEX_ENTITY_RE = re.compile(r"&#x([0-9a-f]+);", re.IGNORECASE)
_SCRIPT_RE = re.compile(r"<script[\s>][\s\S]*?</script>", re.IGNORECASE)
_STYLE_RE = re.compile(r"<style[\s>][\s\S]*?</style>", re.IGNORECASE)
_TAG_RE = re.compile(r"<[^>]+>")


def _decode_basic_entities(text: str) -> str:
    return (
        text.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", '"')
        .replace("&apos;", "'")
        .replace("&#39;", "'")
    )


def sanitize_drawio_label(raw: str) -> str:
    xml_decoded = _decode_basic_entities(raw)
    xml_decoded = _DEC_ENTITY_RE.sub(lambda m: chr(int(m.group(1))), xml_decoded)
    xml_decoded = _HEX_ENTITY_RE.sub(lambda m: chr(int(m.group(1), 16)), xml_decoded)

    stripped = _SCRIPT_RE.sub(" ", xml_decoded)
    stripped = _STYLE_RE.sub(" ", stripped)
    stripped = _TAG_RE.sub(" ", stripped)

    return re.sub(r"\s+", " ", _decode_basic_entities(stripped)).strip()


@dataclass
class _RawMxCell:
    id: str | None = None
    value: str | None = None
    style: str | None = None
    vertex: str | None = None
    edge: str | None = None
    source: str | None = None
    target: str | None = None
    parent: str | None = None
    x: float | None = None
    y: float | None = None


def _parse_float(raw: str | None) -> float | None:
    if raw is None:
        return None
    try:
        val = float(raw)
        return None if math.isnan(val) else val
    except ValueError:
        return None


def _collect_mx_cells(elem: Element, out: list[_RawMxCell]) -> None:
    for child in elem:
        tag = child.tag.split("}")[-1]
        if tag == "mxCell":
            geom = next(
                (g for g in child if g.tag.split("}")[-1] == "mxGeometry"),
                None,
            )
            out.append(
                _RawMxCell(
                    id=child.attrib.get("id"),
                    value=child.attrib.get("value"),
                    style=child.attrib.get("style"),
                    vertex=child.attrib.get("vertex"),
                    edge=child.attrib.get("edge"),
                    source=child.attrib.get("source"),
                    target=child.attrib.get("target"),
                    parent=child.attrib.get("parent"),
                    x=_parse_float(geom.attrib.get("x")) if geom is not None else None,
                    y=_parse_float(geom.attrib.get("y")) if geom is not None else None,
                )
            )
        elif tag in ("object", "UserObject"):
            inner: list[_RawMxCell] = []
            _collect_mx_cells(child, inner)
            for c in inner:
                if not c.id and "id" in child.attrib:
                    c.id = child.attrib["id"]
                if not c.value and "label" in child.attrib:
                    c.value = child.attrib["label"]
                out.append(c)
        elif tag in ("mxfile", "diagram", "mxGraphModel", "root"):
            _collect_mx_cells(child, out)


def import_drawio(source: str, title: str | None = None) -> ImportResult:
    warnings: list[str] = []
    errors: list[str] = []
    trimmed = source.strip()

    if not trimmed:
        return ImportResult(
            ok=False,
            source_format="drawio",
            preserved_source=source,
            warnings=warnings,
            errors=["Draw.io XML input is empty."],
        )

    if _XXE_DECL_RE.search(trimmed):
        return ImportResult(
            ok=False,
            source_format="drawio",
            preserved_source=source,
            warnings=warnings,
            errors=[
                "XML DOCTYPE and ENTITY declarations are disallowed for security (XXE prevention)."
            ],
        )

    try:
        root = DefusedET.fromstring(trimmed)
    except DefusedXmlException as err:
        return ImportResult(
            ok=False,
            source_format="drawio",
            preserved_source=source,
            warnings=warnings,
            errors=[
                "XML DOCTYPE and ENTITY declarations are disallowed for security (XXE prevention): "
                f"{err}"
            ],
        )
    except ParseError as err:
        line, col = err.position
        return ImportResult(
            ok=False,
            source_format="drawio",
            preserved_source=source,
            warnings=warnings,
            errors=[f"Malformed Draw.io XML (line {line}, col {col}): {err}"],
        )

    root_tag = root.tag.split("}")[-1]
    if root_tag == "mxfile":
        first_diagram = next((c for c in root if c.tag.split("}")[-1] == "diagram"), None)
        if first_diagram is not None:
            has_model = any(c.tag.split("}")[-1] == "mxGraphModel" for c in first_diagram)
            text_payload = (first_diagram.text or "").strip()
            if text_payload and not has_model:
                return ImportResult(
                    ok=False,
                    source_format="drawio",
                    preserved_source=source,
                    warnings=warnings,
                    errors=[
                        "Compressed Draw.io <diagram> payloads are not supported; "
                        "export uncompressed XML."
                    ],
                )

    cells: list[_RawMxCell] = []
    _collect_mx_cells(root, cells)

    if not cells:
        return ImportResult(
            ok=False,
            source_format="drawio",
            preserved_source=source,
            warnings=warnings,
            errors=[
                "Invalid Draw.io XML: no <mxCell> elements found inside <mxGraphModel>/<root>."
            ],
        )

    parent_counts: dict[str, int] = {}
    for c in cells:
        if c.parent and c.parent not in ("0", "1"):
            parent_counts[c.parent] = parent_counts.get(c.parent, 0) + 1

    zones: list[DiagramZone] = []
    zone_ids: set[str] = set()
    nodes: list[DiagramNode] = []
    node_ids: set[str] = set()
    raw_edges: list[_RawMxCell] = []

    for cell in cells:
        cid = cell.id.strip() if cell.id else ""
        if not cid or cid in ("0", "1"):
            continue

        style = cell.style or ""
        label = sanitize_drawio_label(cell.value or "")

        if cell.edge == "1":
            raw_edges.append(cell)
            continue

        is_container = parent_counts.get(cid, 0) > 0 or "swimlane" in style or "group" in style

        if is_container and cell.vertex == "1":
            parent_id = cell.parent if cell.parent and cell.parent not in ("0", "1") else None
            zones.append(
                DiagramZone(
                    id=cid,
                    label=label or cid,
                    eyebrow=label or cid,
                    parent_id=parent_id,
                )
            )
            zone_ids.add(cid)
            continue

        if cell.vertex == "1":
            kind: NodeKind = infer_kind_from_label(label or cid)
            if "shape=cylinder" in style:
                kind = "database"
            elif "rhombus" in style:
                kind = "decision"
            elif "shape=umlActor" in style:
                kind = "user"

            zone_id = cell.parent if cell.parent and cell.parent not in ("0", "1") else None
            nodes.append(
                DiagramNode(
                    id=cid,
                    label=label or cid,
                    kind=kind,
                    zone_id=zone_id,
                    x=cell.x,
                    y=cell.y,
                )
            )
            node_ids.add(cid)

    edges: list[DiagramEdge] = []
    for cell in raw_edges:
        cid = cell.id.strip() if cell.id else None
        from_id = cell.source.strip() if cell.source else ""
        to_id = cell.target.strip() if cell.target else ""
        label = sanitize_drawio_label(cell.value or "")
        style = cell.style or ""

        if not from_id or not to_id:
            warnings.append(
                f'Skipped edge "{cid or "unknown"}" missing source or target reference.'
            )
            continue
        if from_id not in node_ids or to_id not in node_ids:
            ref = cid or f"{from_id}->{to_id}"
            warnings.append(f'Edge "{ref}" references missing node(s): {from_id} -> {to_id}.')
            continue

        edges.append(
            DiagramEdge(
                id=cid,
                from_node=from_id,
                to=to_id,
                label=label or None,
                role="default",
                style="dashed" if "dashed=1" in style else "solid",
            )
        )

    for n in nodes:
        if n.zone_id and n.zone_id not in zone_ids:
            n.zone_id = None

    if not nodes:
        return ImportResult(
            ok=False,
            source_format="drawio",
            preserved_source=source,
            warnings=warnings,
            errors=["No vertex <mxCell> nodes found in Draw.io XML."],
        )

    doc = DiagramDocument(
        type="architecture",
        title=title or "Imported Draw.io Diagram",
        nodes=nodes,
        zones=zones,
        edges=edges,
    )
    return ImportResult(
        ok=True,
        source_format="drawio",
        preserved_source=source,
        document=doc,
        warnings=warnings,
        errors=errors,
    )
