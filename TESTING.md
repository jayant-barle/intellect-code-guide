# Testing Guide — PyLens Diagram Design Engine

## Test Runner

```sh
npm test
```

## Verification Summary (v1.6.6 Python Backend Production Readiness Audit)

- Hardened `backend/app/api/main.py`: explicit `PYLENS_CORS_ORIGINS` validation at startup (rejects `*` wildcard, empty, and non-`http(s)://` origins), restricted CORS methods/headers, `PYLENS_MAX_BODY_BYTES` request-size guard (`413`), explicit `debug=False` + traceback-free global `500` handler, and `/health` readiness verification (`54` registry types + `resvg_py` availability).
- Added `test_production_config_cors_size_limit_and_safe_errors` in `backend/tests/test_api.py`.
- `python -m pytest -v` (in `backend/`): **48/48 passed**; `python -m ruff check .` & `python -m ruff format --check .`: **0 errors** across 57 files; `python -m app.cli.diagram_cli doctor`: `ok: true`; `python -m pip check`: no broken requirements.
- Isolated clean-venv & live Uvicorn smoke test (`pip install backend/`, `uvicorn app.api.main:app --host 127.0.0.1 --port 18765`, `PYLENS_CORS_ORIGINS=https://staging.pylens.example,http://localhost:5173`, `PYLENS_MAX_BODY_BYTES=4096`): verified `resvg-py==0.5.0`, `diagram_cli doctor` (`ok: true` from `backend/`), exact-limit `4096B` pass vs. `413` on `4097B` (`Content-Length` and chunked `Transfer-Encoding` without `Content-Length`), explicit CORS enforcement, `GET /health`, `/api/diagrams/{types,profiles}`, `POST /api/diagrams/{generate,render,validate}`, and genuine `\x89PNG\r\n\x1a\n` `/api/diagrams/export` (`format: "png"`). No remote staging platform is configured in the repo, so remote deployment was not executed.
- Frontend checks: `npm test` (**84/84 passed** across 23 suites), `npm run lint` (**0 errors**, 9 pre-existing warnings), `npx tsc --noEmit` (**0 errors**), `npm run build` (**succeeded**).

## Verification Summary (v1.6.5 Genuine Python PNG Export)

- Replaced the SVG-payload PNG fallback in `backend/app/diagrams/exporters/__init__.py` with genuine in-memory SVG-to-PNG rasterization via `render_svg_to_png_bytes()` in `backend/app/diagrams/exporters/png.py` backed by `resvg-py>=0.5.0` (added to `backend/pyproject.toml`).
- Preserves `sanitize_svg_safety()` before rasterization, exact dimensions/scaling (`width`, `height`, `scale`), transparent vs. explicit backgrounds, text/labels/arrows/geometry, and raises clear `ValueError` errors on invalid/empty/non-SVG input without creating temporary files.
- Updated `backend/tests/test_exporters.py`, `backend/tests/test_api.py`, and `backend/tests/test_phase4_ts_parity.py` to verify genuine `\x89PNG\r\n\x1a\n` bytes, `IHDR` dimensions, pixel alpha/background behavior, and `/api/diagrams/export` base64 PNG payloads (while TS synchronous `exportDiagram(..., "png")` remains unchanged and browser export continues using `renderSvgToPngBlob()`).
- `python -m pytest -v` (in `backend/`): **47/47 tests passing**; `python -m ruff check .` & `python -m ruff format --check .`: **0 errors** across 57 files.

## Verification Summary (v1.6.4 FastAPI Diagram API Integration Audit)

- Extended `backend/tests/test_api.py` (**6/6 API integration tests passing** via FastAPI `TestClient`) covering all 10 endpoints (`GET /health`, `GET /api/diagrams/types`, `GET /api/diagrams/profiles`, `POST /api/diagrams/{generate,layout,render,validate,autofix,import,export}`):
  - Registry category/search filtering, 5 profile presets (`sizeDimensions`, `detailBudgets`), and `422` rejection on invalid query/body schemas, malformed JSON, unknown diagram types, and unsupported import/export formats.
  - Engine/validator/autofix wiring (`/layout` with `DesignProfile`, `/validate` reporting `text-overflow` without mutating, `/autofix` repairing long labels and populating `appliedFixes`).
  - Importer + security handling (`mermaid`, `excalidraw`, `plantuml`, `drawio`), including XXE `<!DOCTYPE`/`<!ENTITY` rejection (`ok: false`), malformed XML rejection, and `<script>` sanitization.
  - All 5 export formats (`html`, `svg`, `json` Block Registry `version: "1.0"`, `pdf` base64 `%PDF-1.4`, `png` base64 SVG payload).
  - `/api/diagrams/generate` local mode (no API keys), mocked external AI Gateway (`httpx.MockTransport` -> `source: "ai"`), and automatic HTTP 502 fallback (`source: "local"`).
- **Mocked external dependencies:** `httpx.AsyncClient` is patched with `httpx.MockTransport` for AI Gateway success and 502 fallback tests; zero live network calls are made.
- **Known API contract notes:** `POST /api/diagrams/export` returns JSON (`ExportApiResponse` with base64 `content` for `pdf` and `png`) rather than raw binary HTTP bodies; `png` export returns sanitized SVG bytes (`image/png` metadata) matching `exporter.ts`; `POST /api/diagrams/import` returns HTTP `200` with `ok: false` on semantic/XML/XXE errors while Pydantic schema errors return `422`.
- `python -m pytest -v` (in `backend/`): **46/46 tests passing** (6 API integration tests + 40 unit, security, and TypeScript parity tests); `python -m ruff check .` & `python -m ruff format --check .`: **0 errors** across 56 files.

## Verification Summary (v1.6.3 Connector Edge-Case Parity)

- Extended `backend/tests/test_edge_case_parity.py` with `test_connector_edge_case_parity_across_diagram_types` and `test_raw_connector_geometry_validation_parity` covering missing/invalid node refs, self-referencing connectors, multiple/bidirectional connectors, very long connector labels, empty connector collections, cyclic graphs, zero-value Sankey edges, diagonal segments, crowded endpoints, intersecting connectors, clipped labels, and zero-length boundary connectors across `architecture`, `flowchart`, `sequence`, `state`, and `sankey`.
- `python -m pytest -v` (in `backend/`): **42/42 tests passing** (`0` failures); `python -m ruff check .` & `python -m ruff format --check .`: **0 errors**.

## Verification Summary (v1.6.2 Merge Regression Fix)

- `npm test`: **84/84 tests passing** across 23 suites.
- `npm run lint`: **0 errors** (9 pre-existing warnings in unrelated UI/route files).
- `npx tsc --noEmit`: **0 errors**.
- `npm run build`: **Succeeded** (`1.57s`).

## Verification Summary (v1.6.1 In-Flight AI Request Deduplication)

- Added `src/lib/__tests__/analyze-dedup.test.ts` (**5/5 tests passing**) covering 5 simultaneous identical requests (1 AI call), distinct concurrent hashes (separate calls), error propagation + cleanup + retry, post-completion cache hit preservation, and race-safe `finally` cleanup.
- **Deployment limitation:** `inFlightAnalyses` deduplicates concurrent requests within the same Node/worker instance; separate serverless instances do not share in-memory maps.

## Verification Summary (v1.6.0 Python Migration Phase 6)

- Added `src/lib/diagram/python-api.ts`, `src/lib/diagram/dual-run.ts`, `src/lib/diagram/__tests__/python-api.test.ts` (**5/5 tests passing**), and `backend/tests/PHASE6_PARITY_REPORT.md`.
- Integrated `PYLENS_USE_PYTHON_DIAGRAMS` / `VITE_PYLENS_USE_PYTHON_DIAGRAMS` and `PYLENS_DIAGRAM_DUAL_RUN` into `src/lib/diagram/diagram.functions.ts` and `src/components/DiagramStudio.tsx` (defaulting to TypeScript engine when unset).
- Live FastAPI + `python-api.ts` + `dual-run.ts` connectivity verified against `uvicorn app.api.main:app`: `health`, `types` (`54`), `profiles` (`5`), `layoutMatch: true`, `renderMatch: true`, `valValid: true`, `importMatch: true`, and `pdfMatch: true`.
- `python -m pytest -v` (in `backend/`): **39/39 passed**; `python -m ruff check .` & `python -m ruff format --check .`: **0 errors**; `npm test`: **79/79 passed** across 22 suites; `npm run lint`: **0 errors**; `npx tsc --noEmit`: **0 errors**; `npm run build`: **Succeeded**.

## Verification Summary (v1.5.0 Python Migration Phase 5)

- Implemented `backend/app/ai/` (`intent.py`, `local_generator.py`, `gateway.py`), `backend/app/api/` (FastAPI `main.py`, `routes/diagrams.py`), `backend/app/mcp/` (`tools.py`, `server.py`), `backend/app/cli/diagram_cli.py`, and updated `.github/workflows/diagram-ci.yml`.
- `python -m pytest -v` (in `backend/`): **39/39 tests passing** (`1.75s`), including `test_ai_and_tools.py`, `test_api.py` (FastAPI `TestClient`), and `test_phase5_ts_parity.py` verifying exact `detectDiagramIntent` and `generateDiagramLocally` parity against `src/lib/diagram/ai.server.ts`.
- `python -m ruff check .` and `python -m ruff format --check .` (in `backend/`): **0 errors** across 54 files.
- Existing TS app (`npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`): verified passing with zero TS code changes.

## Verification Summary (v1.4.0 Python Migration Phase 4)

- Implemented `backend/app/diagrams/importers/` (`mermaid.py`, `drawio.py` with `defusedxml` + XXE rejection, `excalidraw.py`, `plantuml.py`, `common.py`, `__init__.py`) and `backend/app/diagrams/exporters/` (`pdf.py`, `__init__.py`).
- `python -m pytest -v` (in `backend/`): **33/33 tests passing** (`1.02s`), including `test_importers.py`, `test_exporters.py`, and `test_phase4_ts_parity.py` verifying byte-for-byte parity on all 4 importers and all 5 export formats (`html`, `svg`, `json`, `pdf`, `png` fallback) against `src/lib/diagram/{importers,exporter}.ts`.
- `python -m ruff check .` and `python -m ruff format --check .` (in `backend/`): **0 errors** across 38 files.
- Existing TS app (`npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`): verified passing with zero TS code changes.

## Verification Summary (v1.3.0 Python Migration Phase 3)

- Implemented `backend/app/diagrams/validator.py` (`sanitize_svg_safety`, `validate_diagram`, `render_and_validate_with_auto_fix`, `validate_raw_geometry`).
- `python -m pytest -v` (in `backend/`): **26/26 tests passing** (`1.47s`), including `test_validator.py` (9 tests) and `test_phase3_ts_parity.py` verifying exact parity on `ValidationReport`, `appliedFixes`, `validateRawGeometry`, and `sanitizeSvgSafety` across all 54 diagram types against `src/lib/diagram/validator.ts`.
- `python -m ruff check .` and `python -m ruff format --check .` (in `backend/`): **0 errors** across 27 files.
- Existing TS app (`npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`): verified passing with zero TS code changes.

## Verification Summary (v1.2.0 Python Migration Phase 2)

- Implemented `backend/app/diagrams/{primitives.py,animation.py,renderer.py}` and `backend/app/diagrams/layouts/{__init__.py,graph.py,charts.py,specialized.py}`.
- `python -m pytest -v` (in `backend/`): **16/16 tests passing** (`0.48s`), including `test_all_54_types_exact_layout_svg_and_html_parity_with_ts` verifying byte-for-byte `LayoutResult`, `svg`, `html`, and `step` animation parity across all 54 diagram types and 19 layout families against the live TypeScript engine (`backend/tests/PHASE2_IMPLEMENTATION_NOTES.md`).
- `python -m ruff check .` and `python -m ruff format --check .` (in `backend/`): **0 errors** across 24 files.
- Existing TS app (`npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`): verified passing with zero TS code changes.

## Verification Summary (v1.1.0 Python Migration Phase 1)

- Implemented `backend/` foundation (`pyproject.toml`, `app/models/`, `app/diagrams/{registry.py,tokens.py}`, `tests/`).
- `python -m pytest -v` (in `backend/`): **10/10 tests passing** covering Pydantic v2 schemas, camelCase round-trip serialization, all 54 diagram types, all 19 layout families, all 5 default profiles, WCAG 4.5:1 contrast math, and live cross-language parity against `src/lib/diagram/{types,registry,tokens}.ts` (`backend/tests/PHASE1_PARITY_REPORT.md`).
- `python -m ruff format --check .` and `python -m ruff check .` (in `backend/`): **0 errors**.
- Existing TS app (`npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`): verified passing with zero TS code changes.

## Verification Summary (v1.0.11 Python Migration Planning)

- Audit and planning only (`PYTHON_MIGRATION_PLAN.md`); no runtime TypeScript or Python code was added or modified.
- Planned Python verification strategy (`backend/tests/` via `pytest`):
  - **Unit & Schema Parity:** Pydantic v2 validation, 54-type registry, 5 design profiles, WCAG contrast math.
  - **54-Type Golden Parity:** Cross-language golden fixture comparisons (TS vs Python `LayoutResult`, `ValidationReport`, SVG/HTML) covering every one of the 54 diagram types and 19 layout families.
  - **Security & Robustness:** `defusedxml` XXE/DOCTYPE rejection on Draw.io XML, SVG safety sanitization, and `resolve_safe_workspace_path` traversal rejection.
  - **Dual-Run CI:** Run both `npm test` (TS) and `pytest` (Python) during Phases 1–6 before retiring TS modules in `v2.0.0`.

## Verification Summary (v1.0.10 Diagram Studio Title Render Optimization)

- Added `src/lib/diagram/__tests__/render-memo.test.ts` (**4/4 tests passing**) verifying `createDiagramRenderMemo` keeps layout/validation execution count at `1` across 10 title keystrokes on `architecture` diagrams while updating `<title>`, `aria-label`, and `blockRegistry.title`, recomputes on `loop` title changes and on `nodes`/`edges`/profile dimension or theme changes, and preserves updated titles across `html`, `svg`, `json`, and `pdf` exports.
- `npm test`: **74/74 tests passing** across 21 suites; `npm run lint`: **0 errors**; `npx tsc --noEmit`: **0 errors**; `npm run build`: **Succeeded**.

## Verification Summary (v1.0.9 Custom SVG Geometry Validation)

- Added `src/lib/diagram/__tests__/custom-geometry-validation.test.ts` (**5/5 tests passing**) covering `bar`, `line`, `radar`, `polar`, `heatmap`, `treemap`, and `packet-structure` `customBounds` validation, out-of-bounds, label overlaps, decorative-shape non-false-positives, dense bar chart collisions, and container text overflow.
- `npm test`: **70/70 tests passing** across 20 suites; `npm run lint`: **0 errors**; `npx tsc --noEmit`: **0 errors**; `npm run build`: **Succeeded**.

## Verification Summary (v1.0.8 Centralized AI JSON Parser)

- Added `src/lib/__tests__/json-parser.test.ts` (**6/6 tests passing**) covering plain JSON, markdown-fenced JSON, `json`-tagged fences, prose-wrapped JSON, malformed/empty output errors, and `analyze-run.server.ts` re-export compatibility.
- `npm test`: **65/65 tests passing** across 19 suites; `npm run lint`: **0 errors**; `npx tsc --noEmit`: **0 errors**; `npm run build`: **Succeeded**.

## Verification Summary (v1.0.7 Python Server Module Regression Tests)

- Added regression suites for all five Python server modules + `code-fixer.ts`:
  - `src/lib/__tests__/analyze-and-local.test.ts` (`analyze-run.server.ts`, `local-analyzer.server.ts`)
  - `src/lib/__tests__/optimizer-and-fixer.test.ts` (`optimizer.server.ts`, `code-fixer.ts`)
  - `src/lib/__tests__/test-generator.test.ts` (`test-generator.server.ts`)
  - `src/lib/__tests__/codebase-analyzer.test.ts` (`codebase-analyzer.server.ts`)
- Fixed empty-stdin hang (`if (options.input !== undefined)`) in `optimizer.server.ts` and `test-generator.server.ts`.
- `npm test`: **59/59 tests passing** across 18 suites; `npm run lint`: **0 errors**; `npx tsc --noEmit`: **0 errors**; `npm run build`: **Succeeded**.

## Verification Summary (v1.0.6 Complete ESLint Cleanup)

- `npm run lint`: **0 errors, 9 pre-existing warnings** (6 `react-refresh/only-export-components` in shadcn/ui primitives and 3 `react-hooks/exhaustive-deps` in `optimizer.tsx` / `test-generator.tsx`).
- Fixed 68 non-Prettier errors (`prefer-const`, `@typescript-eslint/no-explicit-any` in `analyzer.tsx`, and `no-useless-escape` across `importers.ts`, `codebase-analyzer.server.ts`, `test-generator.server.ts`) and 698 Prettier formatting differences.
- `npm test`: **40/40 tests passing**; `npx tsc --noEmit`: **0 errors**; `npm run build`: **Succeeded**.

## Verification Summary (v1.0.5 ESLint / Prettier CRLF Fix)

- Added `"endOfLine": "auto"` to `.prettierrc` to resolve Windows `core.autocrlf = true` CRLF conflicts without reformatting unrelated source files or disabling `prettier/prettier`.
- `npm run lint` dropped from **13,092 problems (13,083 errors, 9 warnings)** to **775 problems (766 errors, 9 warnings)** — eliminating ~12,317 CRLF-only errors. Remaining 766 errors are pre-existing formatting/ESLint issues across untouched files.

## Verification Summary (v1.0.4 Dead Code Removal)

- Confirmed zero references across the repository to `analysis.functions.ts`, `analysis.server.ts`, `AnalysisResultView.tsx`, and `TabMockContent.tsx` before deletion.
- Verified active Python analysis smoke test (`generateAnalysis` local fallback) + `npm test` + `npx tsc --noEmit` + `npm run build`.

## Verification Summary (v1.0.3 Draw.io Structural XML Importer)

- `src/lib/diagram/__tests__/drawio-importer.test.ts`: **6/6 test cases passing** covering basic nodes/edges, nested groups/zones, `>` inside attributes, XML entity decoding, HTML/script stripping, `<object>` wrappers, malformed XML errors, dangling edge warnings, empty diagrams, compressed payload rejection, and XXE `DOCTYPE`/`ENTITY` blocking.

## Verification Summary (v1.0.2 Atomic Cache Hit Increment)

- `src/lib/__tests__/cache-hit.test.ts`: **4/4 mocked unit tests passing** (normal hit, repeated hits, explicit RPC error & null-record handling, and source-level verification that read-then-write `cached.hit_count` was removed). Live PostgreSQL concurrent RPC execution was not run because no live Supabase/Postgres instance is connected in this environment.

## Verification Summary (v1.0.1 Post-Implementation Audit)

- `npm test`: **30/30 tests passing** across 10 suites (`audit.test.ts`, `milestone1.test.ts`, `milestone2.test.ts`, `milestone3.test.ts`, `milestone4.test.ts`, `milestone5.test.ts`, `milestone7.test.ts`).
- `npx tsc --noEmit`: **0 errors**.
- `npm run build`: **Succeeded** (client + Nitro SSR).
- Live HTTP SSR check: `/diagrams` (`200 OK`, 66,495 bytes) and `/` (`200 OK`, 54,316 bytes).
- Browser visual screenshot inspection: **Not executed** (Chrome remote debugging `DevToolsActivePort` unavailable in environment).

## 54-Type Test Coverage Matrix

All 54 registered diagram types were tested via `audit.test.ts` for deterministic SVG/HTML rendering, layout bounds, zero validation errors, zero validation warnings (`100/100`), accessibility metadata (`<title>`, `<desc>`, `role="img"`, `aria-label`), and export compatibility (`HTML`, `SVG`, `JSON`, `PDF`).

| #   | Type ID                    | Layout Family        | Validation Score | Exports (HTML/SVG/JSON/PDF) |
| --- | -------------------------- | -------------------- | ---------------- | --------------------------- |
| 1   | `architecture`             | `topology`           | 100/100          | Pass                        |
| 2   | `architecture-delta`       | `delta`              | 100/100          | Pass                        |
| 3   | `it-state`                 | `topology`           | 100/100          | Pass                        |
| 4   | `flowchart`                | `flowchart`          | 100/100          | Pass                        |
| 5   | `sequence`                 | `sequence`           | 100/100          | Pass                        |
| 6   | `state`                    | `state-machine`      | 100/100          | Pass                        |
| 7   | `er`                       | `entity-schema`      | 100/100          | Pass                        |
| 8   | `steps`                    | `steps-process`      | 100/100          | Pass                        |
| 9   | `timeline`                 | `timeline-gantt`     | 100/100          | Pass                        |
| 10  | `git-graph`                | `timeline-gantt`     | 100/100          | Pass                        |
| 11  | `swimlane`                 | `swimlane-blueprint` | 100/100          | Pass                        |
| 12  | `quadrant`                 | `cartesian-chart`    | 100/100          | Pass                        |
| 13  | `radar`                    | `radial-chart`       | 100/100          | Pass                        |
| 14  | `polar`                    | `radial-chart`       | 100/100          | Pass                        |
| 15  | `loop`                     | `radial-chart`       | 100/100          | Pass                        |
| 16  | `nested`                   | `hierarchy-tree`     | 100/100          | Pass                        |
| 17  | `tree`                     | `hierarchy-tree`     | 100/100          | Pass                        |
| 18  | `org-chart`                | `hierarchy-tree`     | 100/100          | Pass                        |
| 19  | `layers`                   | `layers-medallion`   | 100/100          | Pass                        |
| 20  | `exploded`                 | `axonometric`        | 100/100          | Pass                        |
| 21  | `axonometric-plan`         | `axonometric`        | 100/100          | Pass                        |
| 22  | `venn`                     | `venn-pyramid`       | 100/100          | Pass                        |
| 23  | `pyramid`                  | `venn-pyramid`       | 100/100          | Pass                        |
| 24  | `bar`                      | `cartesian-chart`    | 100/100          | Pass                        |
| 25  | `waterfall`                | `cartesian-chart`    | 100/100          | Pass                        |
| 26  | `treemap`                  | `matrix-grid`        | 100/100          | Pass                        |
| 27  | `heatmap`                  | `matrix-grid`        | 100/100          | Pass                        |
| 28  | `line`                     | `cartesian-chart`    | 100/100          | Pass                        |
| 29  | `gantt`                    | `timeline-gantt`     | 100/100          | Pass                        |
| 30  | `scatter`                  | `cartesian-chart`    | 100/100          | Pass                        |
| 31  | `high-level`               | `topology`           | 100/100          | Pass                        |
| 32  | `process`                  | `steps-process`      | 100/100          | Pass                        |
| 33  | `medallion`                | `layers-medallion`   | 100/100          | Pass                        |
| 34  | `data-flow`                | `topology`           | 100/100          | Pass                        |
| 35  | `dp-integration`           | `topology`           | 100/100          | Pass                        |
| 36  | `dp-security-matrix`       | `matrix-grid`        | 100/100          | Pass                        |
| 37  | `sankey`                   | `sankey-flow`        | 100/100          | Pass                        |
| 38  | `fishbone`                 | `hierarchy-tree`     | 100/100          | Pass                        |
| 39  | `wardley`                  | `cartesian-chart`    | 100/100          | Pass                        |
| 40  | `kanban`                   | `board-map`          | 100/100          | Pass                        |
| 41  | `journey`                  | `swimlane-blueprint` | 100/100          | Pass                        |
| 42  | `service-blueprint`        | `swimlane-blueprint` | 100/100          | Pass                        |
| 43  | `deployment`               | `topology`           | 100/100          | Pass                        |
| 44  | `dependency`               | `topology`           | 100/100          | Pass                        |
| 45  | `uml-class`                | `entity-schema`      | 100/100          | Pass                        |
| 46  | `story-map`                | `board-map`          | 100/100          | Pass                        |
| 47  | `db-schema`                | `entity-schema`      | 100/100          | Pass                        |
| 48  | `sbgn`                     | `topology`           | 100/100          | Pass                        |
| 49  | `requirement-traceability` | `layers-medallion`   | 100/100          | Pass                        |
| 50  | `event-modeling`           | `swimlane-blueprint` | 100/100          | Pass                        |
| 51  | `unit-grid`                | `matrix-grid`        | 100/100          | Pass                        |
| 52  | `schedule-network`         | `flowchart`          | 100/100          | Pass                        |
| 53  | `packet-structure`         | `packet-bitfield`    | 100/100          | Pass                        |
| 54  | `procedure-chart`          | `swimlane-blueprint` | 100/100          | Pass                        |
