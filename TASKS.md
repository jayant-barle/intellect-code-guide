# Tasks — PyLens Diagram Design Engine

## Milestone 1: Audit, Documentation & Core Foundation

- [x] Audit existing Pylens codebase and `cathrynlavery/diagram-design` reference
- [x] Create `PRD.md`, `ARCHITECTURE.md`, `IMPLEMENTATION_PLAN.md`, `TASKS.md`, `TESTING.md`, `CHANGELOG.md`, `THIRD_PARTY_LICENSES.md`
- [x] Implement `src/lib/diagram/types.ts` (Zod schemas & TS types)
- [x] Implement `src/lib/diagram/registry.ts` (54 diagram types inventory)
- [x] Implement `src/lib/diagram/tokens.ts` (design tokens, themes, presets, profiles)
- [x] Write & run Milestone 1 unit tests

## Milestone 2: Shared Primitives, 54-Type Layout Engine & Renderer

- [x] Implement `src/lib/diagram/primitives.ts` (orthogonal connectors, icons, masks, nodes)
- [x] Implement layout-family generators for all 54 types
- [x] Implement `src/lib/diagram/animation.ts`
- [x] Implement `src/lib/diagram/renderer.ts`
- [x] Write & run Milestone 2 tests (all 54 types)

## Milestone 3: Validation Engine & Auto-Fix Cycle

- [x] Implement geometry, accessibility, WCAG contrast, and SVG safety checks
- [x] Implement automated render-validate-fix cycle
- [x] Write & run Milestone 3 tests

## Milestone 4: Import Engine & Export Service

- [x] Implement Mermaid, Draw.io, Excalidraw, PlantUML importers
- [x] Implement HTML, SVG, PNG, PDF, Block Registry JSON exporters
- [x] Write & run Milestone 4 tests

## Milestone 5: AI Diagram Intelligence & Server Integration

- [x] Implement AI intent detection + semantic generation + local fallback
- [x] Implement TanStack Start server functions & persistence
- [x] Write & run Milestone 5 tests

## Milestone 6: Native Pylens UI Workspace Integration

- [x] Create `/diagrams` route and update `AppSidebar.tsx`
- [x] Build interactive Diagram Studio components
- [x] Verify production build & UI behavior

## Post-Implementation Audit (v1.0.1)

- [x] Audit all 54 diagram types for geometry, accessibility, and export fidelity
- [x] Fix horizontal label-mask clipping, treemap overflow, quadrant normalization, chart PDF export, and warning auto-fix
- [x] Verify CLI, MCP stdio JSON-RPC, SSR HTTP routes, TypeScript, and Vite production build
- [x] Update `TESTING.md` with 54-type coverage matrix and `CHANGELOG.md` (v1.0.1)
- [x] Implement CLI & MCP tools with path safety
- [x] Add CI validation script
- [x] Run full regression, typecheck, build, and finalize docs

## Milestone 7: Developer/Agent CLI, MCP & Final Verification

## Milestone 8: Python Diagram Engine Migration (`PYTHON_MIGRATION_PLAN.md`)

- [x] Phase 0: Audit all TypeScript diagram modules, map features to Python, and document migration plan (`v1.0.11`)
- [x] Phase 1: Scaffold `backend/`, Pydantic v2 models, 54-type `registry.py`, and `tokens.py` (`v1.1.0`)
- [x] Phase 2: Port `primitives.py`, 19 layout families (`layouts/`), `animation.py`, and `renderer.py` (`v1.2.0`)
- [x] Phase 3: Port `validator.py` (geometry, `customBounds`, WCAG, a11y, SVG safety, auto-fix) (`v1.3.0`)
- [x] Phase 4: Port `importers/` (`defusedxml` Draw.io, Mermaid, Excalidraw, PlantUML) and `exporters/` (HTML, SVG, PDF, JSON, PNG fallback) (`v1.4.0`)
- [x] Phase 5: Port `ai/`, FastAPI endpoints, MCP stdio server, CLI, and CI workflow (`v1.5.0`)
- [x] Phase 6: Connect `DiagramStudio.tsx` & `diagram.functions.ts` behind `PYLENS_USE_PYTHON_DIAGRAMS`, add `python-api.ts` & `dual-run.ts`, verify live parity (`v1.6.0`; TS engine retained for rollback)
