# Tasks — PyLens Diagram Design Engine

## Milestone 1: Audit, Documentation & Core Foundation
- [x] Audit existing Pylens codebase and `cathrynlavery/diagram-design` reference
- [x] Create `PRD.md`, `ARCHITECTURE.md`, `IMPLEMENTATION_PLAN.md`, `TASKS.md`, `TESTING.md`, `CHANGELOG.md`, `THIRD_PARTY_LICENSES.md`
- [x] Implement `src/lib/diagram/types.ts` (Zod schemas & TS types)
- [x] Implement `src/lib/diagram/registry.ts` (54 diagram types inventory)
- [x] Implement `src/lib/diagram/tokens.ts` (design tokens, themes, presets, profiles)
- [x] Write & run Milestone 1 unit tests

## Milestone 2: Shared Primitives, 54-Type Layout Engine & Renderer
- [ ] Implement `src/lib/diagram/primitives.ts` (orthogonal connectors, icons, masks, nodes)
- [ ] Implement layout-family generators for all 54 types
- [ ] Implement `src/lib/diagram/animation.ts`
- [ ] Implement `src/lib/diagram/renderer.ts`
- [ ] Write & run Milestone 2 tests (all 54 types)

## Milestone 3: Validation Engine & Auto-Fix Cycle
- [ ] Implement geometry, accessibility, WCAG contrast, and SVG safety checks
- [ ] Implement automated render-validate-fix cycle
- [ ] Write & run Milestone 3 tests

## Milestone 4: Import Engine & Export Service
- [ ] Implement Mermaid, Draw.io, Excalidraw, PlantUML importers
- [ ] Implement HTML, SVG, PNG, PDF, Block Registry JSON exporters
- [ ] Write & run Milestone 4 tests

## Milestone 5: AI Diagram Intelligence & Server Integration
- [ ] Implement AI intent detection + semantic generation + local fallback
- [ ] Implement TanStack Start server functions & persistence
- [ ] Write & run Milestone 5 tests

## Milestone 6: Native Pylens UI Workspace Integration
- [ ] Create `/diagrams` route and update `AppSidebar.tsx`
- [ ] Build interactive Diagram Studio components
- [ ] Verify production build & UI behavior

## Milestone 7: Developer/Agent CLI, MCP & Final Verification
- [ ] Implement CLI & MCP tools with path safety
- [ ] Add CI validation script
- [ ] Run full regression, typecheck, build, and finalize docs
