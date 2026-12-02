# Phase 1 TypeScript Parity Report (`v1.1.0`)

**Verified by:** `backend/tests/test_ts_parity.py` (`test_exact_parity_with_typescript_source`) + `test_schemas.py` + `test_registry.py` + `test_tokens.py`  
**Result:** **10/10 tests passing** in `pytest` (`0.25s`) against live TypeScript sources (`src/lib/diagram/types.ts`, `registry.ts`, `tokens.ts`).

---

## 1. Schemas & Data Models (`types.ts` → `backend/app/models/`)

| TypeScript Construct                                                                                                               | Python Pydantic v2 Model                                 | CamelCase Parity                                                                                                                                        | Notes                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `DIAGRAM_TYPE_IDS` (54)                                                                                                            | `DIAGRAM_TYPE_IDS`, `DiagramTypeId`                      | Exact match                                                                                                                                             | Verified 1:1 list order and values against TS                                       |
| `DIAGRAM_CATEGORIES` (7)                                                                                                           | `DIAGRAM_CATEGORIES`, `DiagramCategory`                  | Exact match                                                                                                                                             | All 7 category literals preserved                                                   |
| `LAYOUT_FAMILIES` (19)                                                                                                             | `LAYOUT_FAMILIES`, `LayoutFamily`                        | Exact match                                                                                                                                             | All 19 layout family literals preserved                                             |
| `NODE_KINDS` (18), `EDGE_ROLES` (5), `EDGE_STYLES` (3), `ANIMATION_MODES` (4), `SIZE_PRESETS` (4), `DETAIL_PRESETS` (3)            | Literal types + tuples                                   | Exact match                                                                                                                                             | Defaults preserved (`service`, `default`, `solid`, `none`, `standard`, `balanced`)  |
| `diagramNodeSchema`, `diagramZoneSchema`, `diagramEdgeSchema`                                                                      | `DiagramNode`, `DiagramZone`, `DiagramEdge`              | `zoneId`, `parentId`, `from`                                                                                                                            | `DiagramEdge.from_node` uses `Field(alias="from")` since `from` is a Python keyword |
| `diagramSeriesSchema`, `diagramPacketFieldSchema`, `animationConfigSchema`                                                         | `DiagramSeries`, `DiagramPacketField`, `AnimationConfig` | `stepDurationMs`, `holdDurationMs`                                                                                                                      | Bounds (`ge=1`, `ge=100, le=2000`, `ge=150, le=3000`) preserved                     |
| `diagramDocumentSchema`                                                                                                            | `DiagramDocument`                                        | `packetFields`, `quadrantAxes` (`xLow`/`xHigh`/`yLow`/`yHigh`)                                                                                          | Default `animation` (`none`, `480`, `720`) preserved                                |
| `PositionedRect`, `PositionedZone`, `PositionedLabelMask`, `PositionedEdge`, `CustomGeometryItem`, `BlockRegistry`, `LayoutResult` | Matching `CamelModel` classes                            | `zoneId`, `edgeId`, `pathD`, `labelMask`, `containerId`, `customSvg`, `customBounds`, `blockRegistry`, `diagramId`, `from`                              | Ready for Phase 2 layout & renderer parity                                          |
| `DesignTokens`, `TypographyTokens`, `designProfileSchema`                                                                          | `DesignTokens`, `TypographyTokens`, `DesignProfile`      | `inkStrong`, `ruleSolid`, `accentTint`, `titleFont`, `bodyFont`, `monoFont`, `customAccent`, `sizePreset`, `detailPreset`, `dottedPaper`, `projectName` | `paper2` kept unaliased to match TS `paper2`                                        |
| `ValidationFinding`, `ValidationReport`                                                                                            | `ValidationFinding`, `ValidationReport`                  | `elementIds`, `autoFixable`, `errorCount`, `warningCount`                                                                                               | Ready for Phase 3 validator parity                                                  |

---

## 2. Diagram Registry (`registry.ts` → `backend/app/diagrams/registry.py`)

- **54/54 diagram types** verified 1:1 against `DIAGRAM_TYPE_REGISTRY` (`id`, `name`, `category`, `layoutFamily`, `description`, `whenToUse`, `complexityBudget.{maxNodes,recommendedNodes}`, `variants`, `keywords`).
- **19/19 layout families** verified as covered with zero missing or duplicate IDs.
- Unknown diagram types raise `ValueError("Unknown diagram type: ...")`.

---

## 3. Design Tokens & Profiles (`tokens.ts` → `backend/app/diagrams/tokens.py`)

- **5/5 default profiles** (`pylens-dark`, `pylens-light`, `editorial-light`, `editorial-dark`, `terminal`) verified byte-for-byte against `DEFAULT_PROFILES` and `resolveTokens(profile)`.
- `GEOMETRY_RULES`, `SIZE_DIMENSIONS`, `DETAIL_BUDGETS`, and `DEFAULT_TYPOGRAPHY` match `tokens.ts` constants.
- `ensure_contrast_accent("#ffaa88", "#f5f5f5", False)` and `ensure_contrast_accent("#223344", "#17191f", True)` produce identical hex outputs to TS `ensureContrastAccent`.

---

## 4. Unavoidable Language Differences

1. `DiagramEdge.from_node`, `PositionedEdge.from_node`, and `BlockRegistryConnection.from_node` use `from_node` as the Python attribute name with `alias="from"` because `from` is a reserved Python keyword; JSON serialization (`by_alias=True`) and JSON deserialization (`model_validate({"from": ...})`) remain 100% identical to TypeScript.
2. JS `Math.round` (half toward `+Infinity`) is replicated with `math.floor(x + 0.5)` (`_js_round`) in `tokens.py` so WCAG color compositing and `ensure_contrast_accent` match TypeScript rounding identically.
