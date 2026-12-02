"""Cross-language parity verification against live TypeScript source modules."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from app.diagrams.registry import DIAGRAM_TYPE_REGISTRY
from app.diagrams.tokens import (
    DEFAULT_PROFILES,
    ensure_contrast_accent,
    resolve_tokens,
)
from app.models.diagram import DIAGRAM_TYPE_IDS, LAYOUT_FAMILIES

REPO_ROOT = Path(__file__).resolve().parents[2]


def _run_ts_snapshot() -> dict:
    script = (
        "import { DIAGRAM_TYPE_IDS, LAYOUT_FAMILIES } from './src/lib/diagram/types.ts';\n"
        "import { DIAGRAM_TYPE_REGISTRY } from './src/lib/diagram/registry.ts';\n"
        "import { DEFAULT_PROFILES, ensureContrastAccent, resolveTokens } "
        "from './src/lib/diagram/tokens.ts';\n"
        "const resolved = Object.fromEntries("
        "DEFAULT_PROFILES.map((p) => [p.id, resolveTokens(p)]));\n"
        "console.log(JSON.stringify({\n"
        "  typeIds: DIAGRAM_TYPE_IDS,\n"
        "  layoutFamilies: LAYOUT_FAMILIES,\n"
        "  registry: DIAGRAM_TYPE_REGISTRY,\n"
        "  profiles: DEFAULT_PROFILES,\n"
        "  resolved,\n"
        "  lightAccent: ensureContrastAccent('#ffaa88', '#f5f5f5', false),\n"
        "  darkAccent: ensureContrastAccent('#223344', '#17191f', true),\n"
        "}));\n"
    )
    proc = subprocess.run(
        ["node", "--experimental-strip-types", "--input-type=module", "-e", script],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    )
    return json.loads(proc.stdout)


def test_exact_parity_with_typescript_source() -> None:
    ts = _run_ts_snapshot()

    assert list(DIAGRAM_TYPE_IDS) == ts["typeIds"]
    assert list(LAYOUT_FAMILIES) == ts["layoutFamilies"]

    for type_id in DIAGRAM_TYPE_IDS:
        py_meta = DIAGRAM_TYPE_REGISTRY[type_id].model_dump(by_alias=True, exclude_none=True)
        assert py_meta == ts["registry"][type_id]

    py_profiles = [p.model_dump(by_alias=True, exclude_none=True) for p in DEFAULT_PROFILES]
    assert py_profiles == ts["profiles"]

    for profile in DEFAULT_PROFILES:
        py_tokens = resolve_tokens(profile).model_dump(by_alias=True, mode="json")
        py_tokens["series"] = list(py_tokens["series"])
        assert py_tokens == ts["resolved"][profile.id]

    assert ensure_contrast_accent("#ffaa88", "#f5f5f5", False) == ts["lightAccent"]
    assert ensure_contrast_accent("#223344", "#17191f", True) == ts["darkAccent"]
