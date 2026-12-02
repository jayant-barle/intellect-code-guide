# Implementation Plan — PyLens Diagram Design Engine

## Milestone 1: Audit, Documentation & Core Foundation (v0.2.0)

- Complete codebase & reference repo audit (`cathrynlavery/diagram-design`).
- Author `PRD.md`, `ARCHITECTURE.md`, `IMPLEMENTATION_PLAN.md`, `TASKS.md`, `TESTING.md`, `CHANGELOG.md`, `THIRD_PARTY_LICENSES.md`.
- Implement `src/lib/diagram/types.ts`, `src/lib/diagram/registry.ts` (all 54 types), and `src/lib/diagram/tokens.ts`.
- Add unit tests for all 54 type definitions, schemas, and design tokens.

## Milestone 2: Shared Primitives, 54-Type Layout Engine & Renderer (v0.3.0)

- Implement `src/lib/diagram/primitives.ts` (orthogonal router, attach-point fanner, label masks, semantic icons, node/zone primitives).
- Implement layout-family generators covering all 54 diagram types.
- Implement `src/lib/diagram/animation.ts` and `src/lib/diagram/renderer.ts` (SVG + Standalone HTML + Block Registry JSON).
- Add tests verifying all 54 diagram types render valid, non-empty SVG & HTML.

## Milestone 3: Validation Engine & Auto-Fix Cycle (v0.4.0)

- Implement `src/lib/diagram/validator.ts` covering geometry, text overflow, connector attachment/crowding/intersection, clipped labels, WCAG contrast, accessibility, and SVG/HTML safety.
- Implement automated render-validate-fix loop.
- Add tests for every defect class and auto-fix behavior.

## Milestone 4: Import Engine & Export Service (v0.5.0)

- Implement Mermaid, Draw.io, Excalidraw, and PlantUML importers with error handling.
- Implement Standalone HTML, SVG, PNG (configurable scale), PDF, and Block Registry JSON exporters.
- Add import/export tests.

## Milestone 5: AI Diagram Intelligence & Server Integration (v0.6.0)

- Implement `src/lib/diagram/ai.server.ts` (intent detection, type selection, semantic generation via `ai-gateway.server.ts` + local fallback) and `src/lib/diagram/diagram.functions.ts`.
- Integrate saved diagrams & design profiles persistence.
- Add AI/API integration tests.

## Milestone 6: Native Pylens UI Workspace Integration (v0.7.0)

- Add `/diagrams` route (`src/routes/diagrams.tsx`) and sidebar link in `src/components/AppSidebar.tsx`.
- Build Diagram Studio UI: NL prompt, 54-type selector, theme/profile manager, import modal, interactive preview, editing controls, validation panel, export menu, animation controls, and saved diagrams drawer.
- Add "Open in Diagram Studio" bridge on `MermaidChart` / `ApiResultView`.

## Milestone 7: Developer/Agent CLI, MCP Integration & Final Verification (v1.0.0)

- Implement `diagram-check`, `diagram-render`, `diagram-export`, `diagram-doctor` CLI & MCP server with safe path restrictions.
- Add optional CI validation script (`npm run diagram:check`).
- Run full test suite, typecheck, lint, and production build; update all docs.

## Milestone 8: Python Diagram Engine Migration (Planned — see `PYTHON_MIGRATION_PLAN.md`)

- **Phase 0 (v1.0.11):** Complete TypeScript-to-Python audit, feature mapping, dependency evaluation, and phased migration plan. _(Done)_
- **Phase 1 (v1.1.0):** Scaffold `backend/`, Pydantic v2 schemas (`types.ts`), 54-type `registry.py`, and `tokens.py` (5 profiles + WCAG math), verified via `pytest`, `ruff`, and live TS parity tests (`backend/tests/PHASE1_PARITY_REPORT.md`). _(Done)_
- **Phase 2 (v1.2.0):** Port `primitives.py`, `layouts/` (19 families / 54 types), `animation.py`, and `renderer.py` with golden SVG/HTML parity. _(Done)_
- **Phase 3 (v1.3.0):** Port `validator.py` (geometry, `customBounds`, contrast, a11y, SVG safety, auto-fix loop). _(Done)_
- **Phase 4 (v1.4.0):** Port `importers/` (`defusedxml` Draw.io, Mermaid, Excalidraw, PlantUML) and `exporters/` (HTML, SVG, PDF 1.4, JSON, PNG fallback). _(Done)_
- **Phase 5 (v1.5.0):** Port `ai/` (intent, local generator, AI Gateway), FastAPI routes, MCP stdio server, CLI, and CI checks. _(Done)_
- **Phase 6 (v1.6.0):** Feature-flagged `DiagramStudio.tsx` / `diagram.functions.ts` integration (`python-api.ts`, `dual-run.ts`), live FastAPI parity verification (`backend/tests/PHASE6_PARITY_REPORT.md`); TS engine retained as default/rollback. _(Done)_
