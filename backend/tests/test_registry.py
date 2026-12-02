"""Registry completeness, family mapping, and lookup tests."""

from __future__ import annotations

import pytest

from app.diagrams.registry import (
    ALL_DIAGRAM_TYPES,
    DIAGRAM_TYPE_REGISTRY,
    get_diagram_type,
    get_layout_family_for_type,
    list_diagram_types_by_category,
    search_diagram_types,
)
from app.models.diagram import DIAGRAM_CATEGORIES, DIAGRAM_TYPE_IDS, LAYOUT_FAMILIES


def test_registry_has_all_54_unique_types_and_19_families() -> None:
    assert len(DIAGRAM_TYPE_IDS) == 54
    assert len(set(DIAGRAM_TYPE_IDS)) == 54
    assert len(ALL_DIAGRAM_TYPES) == 54
    assert len(DIAGRAM_TYPE_REGISTRY) == 54

    assert len(LAYOUT_FAMILIES) == 19
    assert len(set(LAYOUT_FAMILIES)) == 19

    used_families = {meta.layout_family for meta in ALL_DIAGRAM_TYPES}
    assert used_families == set(LAYOUT_FAMILIES)

    for type_id in DIAGRAM_TYPE_IDS:
        meta = get_diagram_type(type_id)
        assert meta.id == type_id
        assert meta.name
        assert meta.description
        assert meta.when_to_use
        assert meta.category in DIAGRAM_CATEGORIES
        assert meta.layout_family in LAYOUT_FAMILIES
        assert meta.complexity_budget.max_nodes >= meta.complexity_budget.recommended_nodes
        assert len(meta.variants) >= 1
        assert len(meta.keywords) >= 1


def test_registry_lookup_search_and_unknown_rejection() -> None:
    assert get_layout_family_for_type("architecture") == "topology"
    assert get_layout_family_for_type("packet-structure") == "packet-bitfield"

    seq = search_diagram_types("sequence")
    assert any(item.id == "sequence" for item in seq)

    bit = search_diagram_types("bitfield")
    assert any(item.id == "packet-structure" for item in bit)

    arch_items = list_diagram_types_by_category("architecture-system")
    assert all(item.category == "architecture-system" for item in arch_items)
    assert len(arch_items) >= 5

    with pytest.raises(ValueError, match="Unknown diagram type"):
        get_diagram_type("nonexistent-diagram")
