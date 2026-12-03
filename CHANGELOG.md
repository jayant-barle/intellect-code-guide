# Changelog

All notable changes to PyLens are documented in this file using [Semantic Versioning](https://semver.org/).

## [1.6.5] - 2026-12-03

### Changed

- Replaced the SVG-payload PNG fallback in `backend/app/diagrams/exporters/__init__.py` with genuine in-memory SVG-to-PNG rasterization (`backend/app/diagrams/exporters/png.py` using `resvg-py>=0.5.0` in `backend/pyproject.toml`), preserving SVG safety sanitization, dimensions/scaling, transparent/explicit backgrounds, and clear `ValueError` error handling.
- Updated `backend/tests/test_exporters.py`, `backend/tests/test_api.py`, `backend/tests/test_phase4_ts_parity.py`, and `TESTING.md` to verify genuine PNG output.

## [1.6.4] - 2026-12-03

### Added

- Expanded `backend/tests/test_api.py` into a full FastAPI integration suite covering all 10 diagram endpoints (`/health`, `/api/diagrams/{types,profiles,generate,layout,render,validate,autofix,import,export}`), `422` schema/malformed-JSON validation, `/validate` vs. `/autofix` behavior, XXE and `<script>` sanitization, all 5 export formats, and mocked `httpx` AI Gateway success/fallback flows; documented integration scope and contract notes in `TESTING.md`.

## [1.6.3] - 2026-12-03

### Added

- Extended `backend/tests/test_edge_case_parity.py` with connector edge-case cross-language parity tests (missing/invalid refs, self-loops, multi/bidirectional edges, long labels, empty edges, cycles, zero-value Sankey, diagonal/crowded/intersecting/clipped-label/zero-length geometry) and updated `TESTING.md`.

## [1.6.2] - 2026-12-03

### Fixed

- Resolved merge regressions from `7086c42` by restoring `src/integrations/supabase/previewAuthStorage.ts`, `src/lib/codebase-analyzer.server.ts`, `src/lib/test-generator.server.ts`, and `src/routeTree.gen.ts` to their pre-merge (`c5100ce`) state and formatting `src/components/CodebaseHistorySection.tsx`, `src/lib/codebase-file-input.ts`, `src/lib/codebase-history.client.ts`, and `src/lib/codebase-analyzer-types.ts`.

## [1.6.1] - 2026-12-03

### Fixed

- Added in-process single-flight deduplication (`executeInFlight` / `inFlightAnalyses` keyed by `codeHash`) in `src/lib/analyze.functions.ts` so concurrent cache-miss requests for identical Python code share one `generateAnalysis` + Supabase upsert call and clean up safely on settle.
- Added concurrency regression tests in `src/lib/__tests__/analyze-dedup.test.ts` and documented the single-process scope in `TESTING.md`.

## [1.6.0] - 2026-12-03

### Added

- Added typed Python Diagram API client (`src/lib/diagram/python-api.ts`) and side-effect-free dual-run parity comparator (`src/lib/diagram/dual-run.ts`), with feature flags `PYLENS_USE_PYTHON_DIAGRAMS` / `VITE_PYLENS_USE_PYTHON_DIAGRAMS` (default disabled) and `PYLENS_DIAGRAM_DUAL_RUN`.
- Wired feature-flagged Python backend routing into `src/lib/diagram/diagram.functions.ts` and `src/components/DiagramStudio.tsx` while preserving `createDiagramRenderMemo` title-edit isolation, `localStorage` persistence, `MERMAID_HANDOFF_KEY`, Supabase persistence, and browser `<canvas>` PNG export.
- Added `response_model_exclude_none=True` on FastAPI diagram routes (`backend/app/api/routes/diagrams.py`) for clean wire parity, frontend tests in `src/lib/diagram/__tests__/python-api.test.ts`, `.env.example` documentation, and `backend/tests/PHASE6_PARITY_REPORT.md`.

## [1.5.0] - 2026-12-03

### Added

- Ported AI diagram intent detection, deterministic local generator, and OpenAI-compatible AI Gateway integration with fallback into `backend/app/ai/`.
- Added FastAPI backend (`backend/app/api/main.py`, `backend/app/api/routes/diagrams.py`) exposing `/health` and `/api/diagrams/{types,profiles,generate,layout,render,validate,autofix,import,export}`.
- Ported workspace-sandboxed diagram tools, JSON-RPC 2.0 stdio MCP server (`backend/app/mcp/`), and CLI (`backend/app/cli/diagram_cli.py`).
- Updated `.github/workflows/diagram-ci.yml` to run Ruff, `pytest`, and Python `diagram_cli.py doctor` alongside Node/TypeScript checks.
- Added `fastapi>=0.115.0`, `httpx>=0.27.0`, and `uvicorn>=0.30.0` to `backend/pyproject.toml` and Phase 5 tests in `backend/tests/{test_ai_and_tools.py,test_api.py,test_phase5_ts_parity.py}`.

## [1.4.0] - 2026-12-03

### Added

- Ported Mermaid, Draw.io XML (`defusedxml` + DOCTYPE/XXE rejection), Excalidraw JSON, and PlantUML importers into `backend/app/diagrams/importers/`.
- Ported Standalone HTML, SVG, Block Registry JSON, minimal PDF 1.4 (`build_vector_pdf_bytes`), and PNG fallback exporters into `backend/app/diagrams/exporters/`.
- Added `defusedxml>=0.7.1` to `backend/pyproject.toml` and Phase 4 tests in `backend/tests/{test_importers.py,test_exporters.py,test_phase4_ts_parity.py}`.

## [1.3.0] - 2026-12-03

### Added

- Ported diagram validation and auto-fix engine (`sanitize_svg_safety`, `validate_diagram`, `render_and_validate_with_auto_fix`, `validate_raw_geometry`) to `backend/app/diagrams/validator.py`, covering node overlaps, out-of-bounds, text overflow, `customBounds` geometry, diagonal/crowded/intersecting connectors, clipped labels, accessibility metadata, WCAG contrast, SVG safety sanitization, and multi-pass auto-fix.
- Added `backend/tests/test_validator.py` and `backend/tests/test_phase3_ts_parity.py` verifying exact parity with `src/lib/diagram/validator.ts` across all 54 diagram types.

## [1.2.0] - 2026-12-03

### Added

- Ported SVG primitives, orthogonal edge routing, semantic icons, static-first animation styles/controls/scripts, all 19 layout families (54 diagram types), and deterministic SVG/HTML rendering into `backend/app/diagrams/{primitives.py,animation.py,renderer.py}` and `backend/app/diagrams/layouts/`.
- Added Phase 2 unit and 54-type byte-for-byte cross-language parity tests in `backend/tests/{test_primitives_and_renderer.py,test_phase2_ts_parity.py}` and documented Ponytail application notes in `backend/tests/PHASE2_IMPLEMENTATION_NOTES.md`.

## [1.1.0] - 2026-12-03

### Added

- Established Python backend foundation under `backend/` (`pyproject.toml`, `app/models/{diagram.py,profile.py,validation.py}`, `app/diagrams/{registry.py,tokens.py}`) for Phase 1 of `PYTHON_MIGRATION_PLAN.md`.
- Ported all Pydantic v2 diagram, profile, layout-result, and validation schemas with camelCase JSON wire compatibility, all 54 diagram types across 19 layout families, and all 5 default design profiles with WCAG contrast helpers.
- Added `backend/tests/` (`10/10` passing via `pytest`, including live TS parity verification) and `backend/tests/PHASE1_PARITY_REPORT.md`.

## [1.0.11] - 2026-12-03

### Added

- Added `PYTHON_MIGRATION_PLAN.md` with a full TypeScript-to-Python audit, 1:1 feature mapping (54 diagram types, 19 layout families, 5 profiles, validator, importers, exporters, AI, MCP, CLI, CI), proposed `backend/` FastAPI/Pydantic architecture, dependency evaluation, frontend/backend boundaries, compatibility/rollback strategy, and phased migration roadmap.
- Updated `ARCHITECTURE.md`, `IMPLEMENTATION_PLAN.md`, `TASKS.md`, and `TESTING.md` with the Python migration plan and parity verification strategy.

## [1.0.10] - 2026-12-03

### Changed

- Added `createDiagramRenderMemo` in `src/lib/diagram/render-memo.ts` to cache `renderAndValidateWithAutoFix` by geometry-affecting fields and patch `<title>`, `aria-label`, and `blockRegistry.title` in O(1) for title-only changes (except `loop`, where `title` is rendered in the central hub).
- Updated `src/components/DiagramStudio.tsx` to isolate live `title` input state from `doc`, commit title changes on blur/save/export, and restrict JSON draft serialization to when the JSON edit tab is active.
- Added regression tests in `src/lib/diagram/__tests__/render-memo.test.ts` and updated `ARCHITECTURE.md` and `TESTING.md`.

## [1.0.9] - 2026-12-03

### Added

- Structured `customBounds` geometry metadata on `LayoutResult` (`src/lib/diagram/types.ts`, `src/lib/diagram/layouts.ts`) for `bar`, `waterfall`, `line`, `scatter`, `radar`, `polar`, `heatmap`, `dp-security-matrix`, `treemap`, and `packet-structure`.
- Extended `validateDiagram` and `validateRawGeometry` (`src/lib/diagram/validator.ts`) to check custom SVG out-of-bounds, overlapping labels, and container text overflow without false positives on decorative shapes.
- Added regression tests in `src/lib/diagram/__tests__/custom-geometry-validation.test.ts` and updated `ARCHITECTURE.md` and `TESTING.md`.

## [1.0.8] - 2026-12-03

### Changed

- Centralized AI JSON fence-stripping and parsing into `src/lib/json-parser.server.ts` (`parseJsonResponse`), reused across `analyze-run.server.ts`, `codebase-analyzer.server.ts`, `optimizer.server.ts`, and `test-generator.server.ts`.
- Added regression tests in `src/lib/__tests__/json-parser.test.ts` and updated `ARCHITECTURE.md` and `TESTING.md`.

## [1.0.7] - 2026-12-03

### Added

- Added regression test suites for `analyze-run.server.ts`, `local-analyzer.server.ts`, `optimizer.server.ts`, `code-fixer.ts`, `test-generator.server.ts`, and `codebase-analyzer.server.ts` (`src/lib/__tests__/`).

### Fixed

- Fixed 5s Python subprocess hang on empty `input` (`""`) in `runPythonProcess` (`src/lib/optimizer.server.ts`, `src/lib/test-generator.server.ts`) by calling `child.stdin.end()` whenever `options.input !== undefined`.

## [1.0.6] - 2026-12-03

### Fixed

- Resolved all remaining 766 ESLint errors (`npm run lint` now passes with **0 errors**, 9 pre-existing warnings):
  - Fixed `prefer-const` in `src/integrations/supabase/previewAuthStorage.ts` and `src/lib/diagram/validator.ts`.
  - Replaced `any` payload type with a discriminated union in `src/routes/analyzer.tsx`.
  - Fixed `no-useless-escape` in `src/lib/diagram/importers.ts`, `src/lib/codebase-analyzer.server.ts`, and `src/lib/test-generator.server.ts`.
  - Applied Prettier formatting across the codebase using `.prettierrc` (`endOfLine: "auto"`).

## [1.0.5] - 2026-12-03

### Fixed

- Added `"endOfLine": "auto"` to `.prettierrc` so Windows CRLF checkouts do not trigger false `prettier/prettier` line-ending errors in `npm run lint`.

## [1.0.4] - 2026-12-03

### Removed

- Removed 4 confirmed unused legacy analysis files: `src/lib/analysis.functions.ts`, `src/lib/analysis.server.ts`, `src/components/AnalysisResultView.tsx`, and `src/components/TabMockContent.tsx`.

## [1.0.3] - 2026-12-03

### Fixed

- Replaced regex-based Draw.io XML parsing in `src/lib/diagram/importers.ts` with structural parsing via `fast-xml-parser` (`XMLValidator` + `XMLParser` with `processEntities: false`).
- Added XXE (`<!DOCTYPE`/`<!ENTITY`) rejection, nested group/zone extraction, `<object>`/`<UserObject>` wrapper support, label HTML/script sanitization, and dangling-edge warnings.
- Added regression tests in `src/lib/diagram/__tests__/drawio-importer.test.ts` and updated `ARCHITECTURE.md` and `TESTING.md`.

## [1.0.2] - 2026-12-03

### Fixed

- Replaced read-then-write `analyses.hit_count` increment in `src/lib/analyze.functions.ts` with atomic PostgreSQL RPC `public.increment_analysis_hit(target_id UUID)` (`drizzle/migrations/0001_atomic_increment_analysis_hit.sql`) via `src/lib/cache-hit.server.ts`.
- Added unit tests in `src/lib/__tests__/cache-hit.test.ts` and updated `ARCHITECTURE.md` and `TESTING.md`.

## [1.0.1] - 2026-12-03

### Fixed

- Eliminated `clipped-label` warnings across all 22 horizontal graph types by widening column spacing (`gapX=108`) and centering/clamping edge label masks in open canvas (`src/lib/diagram/layouts.ts`, `src/lib/diagram/primitives.ts`).
- Clamped `treemap` widths to prevent right-edge overflow and normalized `0..100` coordinates in `quadrant`/`wardley` charts (`src/lib/diagram/layouts.ts`).
- Added `series` and `packetFields` summaries to `buildVectorPdfBytes` (`src/lib/diagram/exporter.ts`) so chart and bitfield PDF exports include full data.
- Enabled `renderAndValidateWithAutoFix` to run on `warningCount > 0` (`text-overflow`) as well as errors (`src/lib/diagram/validator.ts`).
- Added comprehensive 54-type & workflow audit suite (`src/lib/diagram/__tests__/audit.test.ts`) and updated `TESTING.md`.

## [1.0.0] - 2026-12-03

### Added

- Safe-path developer & agent tools (`src/lib/diagram/tools.ts`): `diagramCheckTool`, `diagramRenderTool`, `diagramExportTool`, and `diagramDoctorTool`.
- Stdio MCP server (`src/lib/diagram/mcp-server.ts`) and CLI (`scripts/diagram-cli.ts`) with `npm run diagram:doctor`, `diagram:check`, and `diagram:mcp`.
- Optional CI validation workflow (`.github/workflows/diagram-ci.yml`) and Milestone 7 tests.
- Complete documentation in `README.md`, `PRD.md`, `ARCHITECTURE.md`, `IMPLEMENTATION_PLAN.md`, `TASKS.md`, `TESTING.md`, and `THIRD_PARTY_LICENSES.md`.

## [0.7.0] - 2026-12-03

### Added

- Native PyLens Diagram Studio (`src/components/DiagramStudio.tsx`, `src/routes/diagrams.tsx`) at `/diagrams`.
- Sidebar navigation entry in `src/components/AppSidebar.tsx` and "Open in Diagram Studio" handoff in `src/components/ApiResultView.tsx`.
- Full UI controls: NL prompt, 54-type selector, design system & saved profiles, 4-format import, live validation panel, animation mode selector, saved diagrams manager, and HTML/SVG/PNG/PDF/JSON exports.

## [0.6.0] - 2026-12-03

### Added

- AI Diagram Intelligence (`src/lib/diagram/ai.server.ts`): intent detection across all 54 types, `ai-gateway.server.ts` integration, deterministic local fallback, and automated validate-fix cycle.
- TanStack Start server functions (`src/lib/diagram/diagram.functions.ts`) for generation, rendering, and importing.
- Milestone 5 unit tests (`src/lib/diagram/__tests__/milestone5.test.ts`).

## [0.5.0] - 2026-12-03

### Added

- Import Engine (`src/lib/diagram/importers.ts`) supporting Mermaid, Draw.io XML, Excalidraw JSON, and PlantUML with source preservation and actionable errors.
- Multi-format Export Service (`src/lib/diagram/exporter.ts`) supporting Standalone HTML, sanitized SVG, configurable-scale PNG, PDF 1.4, and Block Registry JSON.
- Milestone 4 unit tests (`src/lib/diagram/__tests__/milestone4.test.ts`).

## [0.4.0] - 2026-12-03

### Added

- Geometry, WCAG contrast, accessibility, and SVG safety validator (`src/lib/diagram/validator.ts`).
- Automated `renderAndValidateWithAutoFix` cycle for label overflow and SVG sanitization.
- Milestone 3 unit tests (`src/lib/diagram/__tests__/milestone3.test.ts`).

## [0.3.0] - 2026-12-03

### Added

- Shared SVG primitives (`src/lib/diagram/primitives.ts`): orthogonal rounded connector router, attach-point fanner, label masks, semantic icons, and node/zone primitives.
- Deterministic layout-family engine (`src/lib/diagram/layouts.ts`) covering all 54 diagram types with sample presets.
- Static-first optional animation service (`src/lib/diagram/animation.ts`) with `none`, `reveal`, `step`, and `loop` modes and `prefers-reduced-motion` support.
- SVG + Standalone HTML + Block Registry JSON renderer (`src/lib/diagram/renderer.ts`) and Milestone 2 tests.

## [0.2.0] - 2026-12-03

### Added

- Completed codebase audit and architectural integration plan for the Pylens Diagram Design Engine.
- Added `PRD.md`, `ARCHITECTURE.md`, `IMPLEMENTATION_PLAN.md`, `TASKS.md`, `TESTING.md`, `THIRD_PARTY_LICENSES.md`, and `CHANGELOG.md`.
- Implemented core diagram semantic schemas (`src/lib/diagram/types.ts`), 54-type Diagram Type Registry (`src/lib/diagram/registry.ts`), and centralized Design Token & Profile system (`src/lib/diagram/tokens.ts`).
- Added Milestone 1 unit tests (`src/lib/diagram/__tests__/milestone1.test.ts`).

## [0.1.0] - 2026-10-01

### Added

- Initial PyLens application with TanStack Start, React 19, Tailwind CSS v4, AI Python Code Analysis, Unit Test Generator, Performance Optimizer, Codebase Analyzer, History & Compare, and Mermaid.js flowchart rendering.
