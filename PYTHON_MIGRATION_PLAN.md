# PyLens Diagram Engine — TypeScript to Python Migration Plan

**Status:** Phase 6 Complete (`v1.6.0` — Feature-flagged React & TanStack Start Python API bridge, `dual-run.ts` parity comparator, live FastAPI parity verified; TS engine retained for `v1.6.0` rollback safety and interactive client editing)  
**Source of Truth Baseline:** PyLens Diagram Design Engine `v1.0.10` (`src/lib/diagram/`, `src/components/DiagramStudio.tsx`, `scripts/diagram-cli.ts`, `.github/workflows/diagram-ci.yml`)  
**Target:** Modular Python backend (`backend/`) preserving 100% feature, schema, rendering, validation, import/export, AI, MCP, and CLI parity while keeping the React 19 / TanStack Start frontend operational.

---

## 1. Existing TypeScript Architecture (Source of Truth)

The existing Diagram Design Engine in `src/lib/diagram/` comprises 15 TypeScript modules, 10 test suites (`74/74` passing under `node --experimental-strip-types --test`), 1 CLI entrypoint, 1 React Studio UI, and 1 CI workflow:

- **Schema & Inventory:**
  - `types.ts` (418 lines): Zod schemas (`diagramDocumentSchema`, `designProfileSchema`, `diagramNodeSchema`, `diagramZoneSchema`, `diagramEdgeSchema`, `diagramSeriesSchema`, `diagramPacketFieldSchema`, `animationConfigSchema`), 54 `DIAGRAM_TYPE_IDS`, 7 `DIAGRAM_CATEGORIES`, 19 `LAYOUT_FAMILIES`, `NODE_KINDS`, `EDGE_ROLES`, `EDGE_STYLES`, `ANIMATION_MODES`, `SIZE_PRESETS`, `DETAIL_PRESETS`, and layout/validation/block-registry interfaces.
  - `registry.ts` (663 lines): `DIAGRAM_TYPE_REGISTRY` and `ALL_DIAGRAM_TYPES` metadata for all 54 types, `getDiagramType`, `listDiagramTypesByCategory`, `searchDiagramTypes`.
  - `tokens.ts` (318 lines): `GEOMETRY_RULES`, `SIZE_DIMENSIONS`, `DETAIL_BUDGETS`, 5 color token sets (`EDITORIAL_LIGHT_TOKENS`, `EDITORIAL_DARK_TOKENS`, `PYLENS_DARK_TOKENS`, `PYLENS_LIGHT_TOKENS`, `TERMINAL_TOKENS`), `DEFAULT_TYPOGRAPHY`, 5 `DEFAULT_PROFILES` (`pylens-dark`, `pylens-light`, `editorial-light`, `editorial-dark`, `terminal`), WCAG luminance/contrast helpers (`parseColor`, `compositeOver`, `relativeLuminance`, `contrastRatio`, `ensureContrastAccent`), `resolveTokens`, profile serialization.
- **Layout & Rendering:**
  - `primitives.ts` (445 lines): `escapeXml`, `estimateTextWidth`, `truncateText`, `renderSemanticIcon`, `fanAttachPoint`, `computeOrthogonalPath`, `routeOrthogonalEdge`, `renderDefs`, `renderZoneSvg`, `renderEdgeSvg`, `renderNodeSvg`.
  - `layouts.ts` (1,482 lines): `computeDiagramLayout` across all 19 layout families and 54 diagram types, plus `buildSampleDocument`.
  - `animation.ts` (133 lines): `buildAnimationStyles`, `buildAnimationControlsHtml`, `buildAnimationScript` (`none`, `reveal`, `step`, `loop`, `prefers-reduced-motion`).
  - `renderer.ts` (157 lines): `renderDiagram` producing `RenderedDiagram` (`svg`, `html`, `blockRegistry`, `layout`, `tokens`, `typography`).
  - `render-memo.ts` (75 lines): `createDiagramRenderMemo` caching `renderAndValidateWithAutoFix` across geometry-neutral `title` edits (except `loop`, where `title` renders inside the central hub).
- **Validation & Auto-Fix:**
  - `validator.ts` (492 lines): `sanitizeSvgSafety`, `validateDiagram`, `validateRawGeometry`, `renderAndValidateWithAutoFix` (node/edge collisions, out-of-bounds, text overflow, custom SVG `customBounds` checks, WCAG contrast, accessibility `<title>`/`role="img"`, SVG safety sanitization).
- **Import & Export:**
  - `importers.ts` (708 lines): `importDiagram` supporting `mermaid`, `drawio` (via `fast-xml-parser` with `processEntities: false` and explicit `<!DOCTYPE`/`<!ENTITY` XXE rejection), `excalidraw`, and `plantuml`.
  - `exporter.ts` (192 lines): `exportDiagram` (`html`, `svg`, `json`, `pdf` via `buildVectorPdfBytes`), plus browser-only `renderSvgToPngBlob` (`Image` + `<canvas>`).
- **AI, Server RPC, UI, CLI, MCP, CI:**
  - `ai.server.ts` (213 lines): `detectDiagramIntent`, `generateDiagramLocally` (deterministic fallback), `generateDiagramFromPrompt` (via `ai-gateway.server.ts` + `LOVABLE_API_KEY` / `OPENAI_API_KEY` / `GEMINI_API_KEY`).
  - `diagram.functions.ts` (90 lines): TanStack Start `createServerFn` endpoints `generateDiagramFn`, `renderDiagramFn`, `importDiagramFn`.
  - `tools.ts` (117 lines) & `mcp-server.ts` (103 lines): `resolveSafeWorkspacePath`, `diagramCheckTool`, `diagramRenderTool`, `diagramExportTool`, `diagramDoctorTool`, JSON-RPC 2.0 stdio MCP server.
  - `scripts/diagram-cli.ts` (34 lines): `doctor`, `check`, `render`, `export`.
  - `src/components/DiagramStudio.tsx` (933 lines) & `src/routes/diagrams.tsx` (16 lines): Interactive studio UI, `localStorage` persistence (`SAVED_DIAGRAMS_KEY`, `SAVED_PROFILES_KEY`, `MERMAID_HANDOFF_KEY` from `ApiResultView.tsx`).
  - `.github/workflows/diagram-ci.yml`: Runs `npm test`, `npm run diagram:doctor`, `npx tsc --noEmit`.

---

## 2. Complete TypeScript-to-Python Feature Mapping

| TypeScript Source                                                            | Exported Symbols / Capabilities                                                                                                                                                                           | Python Target (`backend/`)                                                                       | Notes                                                                                                             |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `src/lib/diagram/types.ts`                                                   | 54 `DIAGRAM_TYPE_IDS`, 7 categories, 19 `LAYOUT_FAMILIES`, Zod schemas, `LayoutResult`, `ValidationReport`, `BlockRegistry`                                                                               | `models/diagram.py`, `models/validation.py`, `models/profile.py`                                 | Pydantic v2 models + `Literal`/`Enum` with exact JSON field aliases (`camelCase`)                                 |
| `src/lib/diagram/registry.ts`                                                | `DIAGRAM_TYPE_REGISTRY`, `ALL_DIAGRAM_TYPES`, `getDiagramType`, `listDiagramTypesByCategory`, `searchDiagramTypes`                                                                                        | `diagrams/registry.py`                                                                           | 1:1 port of all 54 `DiagramTypeMeta` records                                                                      |
| `src/lib/diagram/tokens.ts`                                                  | `GEOMETRY_RULES`, `SIZE_DIMENSIONS`, `DETAIL_BUDGETS`, 5 token themes, 5 `DEFAULT_PROFILES`, WCAG contrast math, `resolveTokens`                                                                          | `diagrams/tokens.py`                                                                             | Pure Python math + Pydantic `DesignProfile` serialization                                                         |
| `src/lib/diagram/primitives.ts`                                              | `escapeXml`, `estimateTextWidth`, `truncateText`, `renderSemanticIcon`, `fanAttachPoint`, `computeOrthogonalPath`, `routeOrthogonalEdge`, `renderDefs`, `renderZoneSvg`, `renderEdgeSvg`, `renderNodeSvg` | `diagrams/primitives.py`                                                                         | Use `xml.sax.saxutils.escape` + identical geometry math                                                           |
| `src/lib/diagram/layouts.ts`                                                 | `computeDiagramLayout` (all 54 types / 19 families), `buildSampleDocument`                                                                                                                                | `diagrams/layouts/` (split by family + `__init__.py` dispatcher)                                 | Split 1,482-line file by layout family while keeping single `compute_diagram_layout` entrypoint                   |
| `src/lib/diagram/animation.ts`                                               | `buildAnimationStyles`, `buildAnimationControlsHtml`, `buildAnimationScript`                                                                                                                              | `diagrams/animation.py`                                                                          | Identical CSS variables, step controls, `prefers-reduced-motion`                                                  |
| `src/lib/diagram/renderer.ts`                                                | `renderDiagram`, `RenderedDiagram`                                                                                                                                                                        | `diagrams/renderer.py`                                                                           | Deterministic SVG + Standalone HTML + `BlockRegistry`                                                             |
| `src/lib/diagram/render-memo.ts`                                             | `createDiagramRenderMemo`                                                                                                                                                                                 | **Stays in TS** (optional Python LRU helper if needed)                                           | React UI keystroke optimization; server remains stateless/memoizable                                              |
| `src/lib/diagram/validator.ts`                                               | `sanitizeSvgSafety`, `validateDiagram`, `validateRawGeometry`, `renderAndValidateWithAutoFix`                                                                                                             | `diagrams/validator.py`                                                                          | Port all geometry, `customBounds`, WCAG, a11y, and SVG safety checks                                              |
| `src/lib/diagram/importers.ts`                                               | `importDiagram` (`mermaid`, `drawio`, `excalidraw`, `plantuml`)                                                                                                                                           | `diagrams/importers/` (`mermaid.py`, `drawio.py`, `excalidraw.py`, `plantuml.py`, `__init__.py`) | Draw.io uses `defusedxml` + explicit `<!DOCTYPE`/`<!ENTITY` rejection                                             |
| `src/lib/diagram/exporter.ts`                                                | `exportDiagram` (`html`, `svg`, `json`, `pdf`), `buildVectorPdfBytes`, `renderSvgToPngBlob`                                                                                                               | `diagrams/exporters/` (`__init__.py`, `pdf.py`, `png.py`)                                        | Pure-Python PDF 1.4 parity; optional `resvg-py` for server PNG; browser `<canvas>` PNG stays in React             |
| `src/lib/diagram/ai.server.ts`                                               | `detectDiagramIntent`, `generateDiagramLocally`, `generateDiagramFromPrompt`                                                                                                                              | `ai/intent.py`, `ai/local_generator.py`, `ai/gateway.py`                                         | OpenAI-compatible `httpx` client + Pydantic validation + deterministic fallback                                   |
| `src/lib/diagram/diagram.functions.ts`                                       | `generateDiagramFn`, `renderDiagramFn`, `importDiagramFn`                                                                                                                                                 | `api/routes/diagrams.py`                                                                         | FastAPI endpoints (`/api/diagrams/generate`, `/render`, `/import`, `/export`, `/validate`, `/types`, `/profiles`) |
| `src/lib/diagram/tools.ts`, `mcp-server.ts`                                  | `resolveSafeWorkspacePath`, 4 MCP tools over stdio JSON-RPC                                                                                                                                               | `mcp/tools.py`, `mcp/server.py`                                                                  | Preserve strict workspace-root path sandboxing                                                                    |
| `scripts/diagram-cli.ts`                                                     | `doctor`, `check`, `render`, `export`                                                                                                                                                                     | `cli/diagram_cli.py`                                                                             | `argparse` CLI matching exit codes and JSON output                                                                |
| `src/components/DiagramStudio.tsx`, `src/routes/diagrams.tsx`                | Interactive UI, `localStorage`, handoff, `<canvas>` PNG export                                                                                                                                            | **Stays in React/TS**                                                                            | Calls Python FastAPI (directly via proxy or thin TanStack server proxy)                                           |
| `src/integrations/supabase/client.server.ts`, `src/lib/analyze.functions.ts` | Existing Python code analysis persistence (`public.analyses`)                                                                                                                                             | **Preserved**                                                                                    | Unchanged; optional future diagram persistence uses same Supabase schema/RLS conventions                          |

---

## 3. Proposed Python Backend Architecture

```text
backend/
├── pyproject.toml
├── app/
│   ├── main.py              # FastAPI app factory, CORS, healthcheck, exception handlers
│   └── config.py            # Env settings (AI keys, workspace root, CORS origins)
├── api/
│   ├── deps.py              # Shared dependencies & path/payload guards
│   └── routes/
│       └── diagrams.py      # /generate, /render, /import, /export, /validate, /types, /profiles
├── models/
│   ├── diagram.py           # DiagramDocument, DiagramNode, DiagramEdge, LayoutResult, BlockRegistry
│   ├── profile.py           # DesignProfile, DesignTokens, TypographyTokens
│   └── validation.py        # ValidationFinding, ValidationReport, ImportResult, ExportResult
├── diagrams/
│   ├── registry.py          # 54 diagram types & metadata
│   ├── tokens.py            # 5 profiles, 5 token sets, WCAG contrast math
│   ├── primitives.py        # SVG primitives, orthogonal router, semantic icons, XML escaping
│   ├── layouts/             # 19 layout families + sample document builders
│   │   ├── __init__.py      # compute_diagram_layout, build_sample_document
│   │   ├── topology.py      # topology, delta, deployment, dependency
│   │   ├── flow.py          # flowchart, sequence, state-machine, steps-process, swimlane-blueprint
│   │   ├── data.py          # entity-schema, layers-medallion, matrix-grid, packet-bitfield
│   │   ├── charts.py        # cartesian-chart, radial-chart, sankey-flow, venn-pyramid
│   │   └── planning.py      # timeline-gantt, hierarchy-tree, board-map, axonometric
│   ├── animation.py         # Static-first CSS/JS animation builder
│   ├── renderer.py          # SVG + Standalone HTML + Block Registry JSON
│   ├── validator.py         # Geometry, customBounds, a11y, WCAG, SVG safety, auto-fix loop
│   ├── importers/
│   │   ├── __init__.py
│   │   ├── mermaid.py
│   │   ├── drawio.py
│   │   ├── excalidraw.py
│   │   └── plantuml.py
│   └── exporters/
│       ├── __init__.py      # html, svg, json, pdf, png dispatcher
│       ├── pdf.py           # Pure-Python PDF 1.4 vector/text builder (1:1 with buildVectorPdfBytes)
│       └── png.py           # Optional resvg-py rasterizer (browser canvas fallback in UI)
├── ai/
│   ├── intent.py            # detect_diagram_intent
│   ├── local_generator.py   # generate_diagram_locally
│   └── gateway.py           # generate_diagram_from_prompt (OpenAI-compatible httpx + fallback)
├── mcp/
│   ├── tools.py             # resolve_safe_workspace_path, check/render/export/doctor
│   └── server.py            # JSON-RPC 2.0 stdio MCP server
├── cli/
│   └── diagram_cli.py       # CLI: doctor, check, render, export
└── tests/
    ├── test_registry_tokens.py
    ├── test_layouts_all_54.py
    ├── test_validator.py
    ├── test_importers.py
    ├── test_exporters.py
    ├── test_ai_and_tools.py
    └── test_parity_golden.py
```

---

## 4. Python Dependencies & Justification

Minimal dependency set (verified on Python 3.14 available in workspace):

- **Runtime (Core):**
  - `fastapi` + `uvicorn[standard]`: Typed async/sync REST API with OpenAPI generation and clean error responses.
  - `pydantic>=2.7`: Replaces Zod (`diagramDocumentSchema`, `designProfileSchema`) with strict validation and `camelCase` JSON aliasing.
  - `defusedxml`: Safe XML parsing for Draw.io XML imports, blocking XXE, external entities, and DTD/billion-laughs attacks.
  - `httpx`: Lightweight HTTP client for calling the OpenAI-compatible AI Gateway (`LOVABLE_API_KEY` / `OPENAI_API_KEY` / `GEMINI_API_KEY`).
- **Standard Library (Zero extra deps):**
  - `xml.sax.saxutils`, `html`, `json`, `re`, `math`, `pathlib`, `argparse`, `sys` (stdio JSON-RPC MCP server, pure-Python PDF 1.4 builder, SVG string builder).
- **Optional Runtime (PNG Server Export):**
  - `resvg-py` (evaluated during Phase 4): Pure Rust wheel without system Cairo/Pango dependencies on Windows/Linux. If wheel availability on Python 3.14 is restricted, PNG export remains browser-handled via `renderSvgToPngBlob` in `DiagramStudio.tsx`.
- **Dev / Verification:**
  - `pytest`, `ruff`, `mypy`: Testing, linting/formatting, and static type checking.

---

## 5. Frontend / Backend Responsibility Boundaries

- **Remains in React / TypeScript (`src/components/DiagramStudio.tsx`, `src/routes/diagrams.tsx`):**
  - Interactive Diagram Studio UI (prompt input, 54-type picker, profile editor, JSON editor tab, live preview, validation drawer, animation controls).
  - Browser-only state: `window.localStorage` (`pylens:diagram:saved-diagrams:v1`, `pylens:diagram:saved-profiles:v1`), `MERMAID_HANDOFF_KEY` integration with `ApiResultView.tsx`, file upload/download dialogs.
  - `createDiagramRenderMemo` / local title-state isolation for instant typing responsiveness.
  - Browser `<canvas>` PNG rasterization (`renderSvgToPngBlob`) as zero-dependency client export (or fallback if server PNG is disabled).
- **Moves to Python Backend (`backend/`):**
  - Authoritative schema validation (`Pydantic`), 54-type registry, design tokens, 19-family layout engine, SVG/HTML renderer, geometry/accessibility/safety validator + auto-fix loop, all 4 importers, HTML/SVG/PDF/JSON (and optional PNG) exporters, AI intent/gateway/local-fallback generator, MCP server, and CLI.
- **Unchanged Existing App Features:**
  - Python code analyzer, optimizer, test generator, codebase analyzer, and Supabase `public.analyses` persistence remain intact.

---

## 6. API & Data Compatibility Strategy

- **JSON Wire Contract Parity:** Pydantic models use `alias_generator=to_camel` + `populate_by_name=True` so `DiagramDocument`, `DesignProfile`, `ValidationReport`, and `BlockRegistry` match the TypeScript JSON shape byte-for-byte (including `localStorage` saved diagrams/profiles).
- **Transport Integration:** During migration, Vite dev proxy (`/api/python/*` → `http://127.0.0.1:8000`) or thin `createServerFn` / `fetch` adapters in `diagram.functions.ts` forward `generate`, `render`, `import`, and `export` calls to FastAPI behind a feature flag (`PYLENS_USE_PYTHON_DIAGRAMS=1`).
- **Dual-Run Parity Mode:** Both TS and Python engines remain callable side-by-side during Phases 1–5 so golden outputs can be diffed before switching traffic.

---

## 7. Export & Rendering Limitations

1. **Font Metrics (`estimateTextWidth`):** Exact browser pixel width varies slightly by OS font rendering; Python must port the exact deterministic character-width heuristic from `primitives.ts` so layout coordinates and overflow checks match TS 1:1.
2. **PNG Export in Headless Environments:** TS `renderSvgToPngBlob` relies on browser `Image` + `<canvas>`. In Python, `resvg-py` provides headless PNG rendering if wheels exist for target platforms (Python 3.14 Windows + Linux CI); otherwise CLI/MCP keeps `["html", "svg", "pdf", "json"]` parity and UI keeps `<canvas>` PNG.
3. **PDF Fidelity:** `buildVectorPdfBytes` produces a compact PDF 1.4 summary/metadata document (not full SVG vector path rasterization). Python should preserve this exact output first, with optional SVG-to-PDF upgrade only as an explicit follow-up.

---

## 8. Phased Migration Plan

| Phase                 | Scope                                                                                                               | Dependencies | Acceptance Criteria                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------- |
| **Phase 0** (Current) | Audit & planning docs (`PYTHON_MIGRATION_PLAN.md`, docs updates)                                                    | None         | Complete mapping & docs committed; zero TS code altered                             |
| **Phase 1**           | `backend/` scaffold, Pydantic models (`types.ts`), 54-type `registry.py`, `tokens.py`                               | Phase 0      | `pytest` passes schema/registry/WCAG token parity against TS fixtures               |
| **Phase 2**           | `primitives.py`, `layouts/` (all 19 families / 54 types), `animation.py`, `renderer.py`                             | Phase 1      | All 54 types render deterministic SVG/HTML matching TS golden snapshots             |
| **Phase 3**           | `validator.py` (geometry, `customBounds`, contrast, a11y, SVG safety, auto-fix)                                     | Phase 2      | All defect classes & auto-fixes pass parity tests                                   |
| **Phase 4**           | `importers/` (Mermaid, Draw.io, Excalidraw, PlantUML) & `exporters/` (HTML, SVG, PDF, JSON, optional PNG)           | Phase 2      | Safe XML/XXE rejection + export parity tests pass                                   |
| **Phase 5**           | `ai/` (intent, local generator, AI Gateway), FastAPI `api/`, `mcp/`, `cli/`, CI workflow updates                    | Phases 3–4   | FastAPI endpoints, MCP stdio tools, CLI commands pass integration & parity tests    |
| **Phase 6**           | Frontend integration (`DiagramStudio.tsx` API bridge behind flag), dual-run parity sign-off, optional TS retirement | Phase 5      | `npm test`, `pytest`, `npm run lint`, `npx tsc --noEmit`, `npm run build` all green |

---

## 9. Testing, Rollback & Versioning Plan

- **Testing Strategy:**
  - Port all existing diagram test scenarios (`milestone1`–`milestone5`, `milestone7`, `audit`, `drawio-importer`, `custom-geometry-validation`, `render-memo`) to `backend/tests/`.
  - Add per-type layout & validation coverage across all **54 diagram types** (addressing the current gap where not all 54 types have independent assertions).
  - Run cross-language golden fixture comparisons (same input `DiagramDocument` / import string → compare TS vs Python `LayoutResult`, `ValidationReport`, and SVG structure).
- **Rollback Strategy:**
  - Keep `src/lib/diagram/*.ts` intact until Phase 6 sign-off.
  - Route `DiagramStudio.tsx` / `diagram.functions.ts` to Python via `PYLENS_USE_PYTHON_DIAGRAMS` env flag; setting `0` immediately restores the TypeScript engine with zero data-format migration needed.
- **Semantic Versioning Plan:**
  - `v1.0.11`: Migration audit & planning documentation (this task).
  - `v1.1.0`–`v1.5.0`: Incremental Python backend phases (Phases 1–5) alongside active TS engine.
  - `v1.6.0`: Opt-in Python diagram backend integration in Studio/CI.
  - `v2.0.0`: Switch default to Python backend and retire duplicate TS engine modules once 100% parity is verified.

---

## 10. Risks & Unresolved Decisions

1. **Deployment Topology:** Confirm whether production Nitro/Cloudflare deployment (`wrangler.json` seen in build output) will host Python FastAPI as a separate service (e.g., Fly.io/Cloud Run/Railway) or sidecar, since Cloudflare Workers cannot run CPython FastAPI directly.
2. **Client-Side Live Editing Latency:** Moving `renderAndValidateWithAutoFix` off-thread/over HTTP adds network RTT on node/edge edits unless `DiagramStudio.tsx` debounces edits or retains a thin client preview/cache (`render-memo.ts`) while Python remains authoritative for validation/AI/import/export.
3. **Server PNG Wheel Compatibility:** `resvg-py` wheel availability on Python 3.14 must be tested in Phase 4 before committing to server-side PNG vs keeping browser `<canvas>` PNG.
4. **54-Type Golden Coverage:** Because existing TS tests do not assert geometry invariants for all 54 types individually, Phase 2 must generate/verify golden fixtures from the live TS engine before porting each layout family.
