# PyLens Diagram Design Engine — Architecture

## 1. Host Application Integration

PyLens is a **TanStack Start** full-stack TypeScript application:

- **Frontend:** React 19, Tailwind CSS v4, Radix UI / shadcn/ui, TanStack Router (`src/routes/`), TanStack Query.
- **Server:** TanStack Start `createServerFn` (`src/lib/*.functions.ts` → `src/lib/*.server.ts`), Nitro server build. The active Python analysis pipeline runs from `src/routes/index.tsx` → `analyzeCode` (`src/lib/analyze.functions.ts`) → `generateAnalysis` (`src/lib/analyze-run.server.ts` + `src/lib/local-analyzer.server.ts`) → `ApiResultView.tsx` + `MermaidChart.tsx` (legacy `analysis.functions.ts`, `analysis.server.ts`, `AnalysisResultView.tsx`, and `TabMockContent.tsx` removed).
- **AI Provider:** `src/lib/ai-gateway.server.ts` (`@ai-sdk/openai-compatible` + `ai` SDK) with local deterministic fallback. LLM JSON response cleanup/parsing is centralized in `src/lib/json-parser.server.ts` (`parseJsonResponse`) across `analyze-run.server.ts`, `codebase-analyzer.server.ts`, `optimizer.server.ts`, and `test-generator.server.ts`.
- **Persistence:** Supabase (`src/integrations/supabase/client.server.ts`) with local/server fallback when offline. Cache hit counts on `public.analyses` are incremented atomically via the PostgreSQL RPC `public.increment_analysis_hit(target_id UUID)` (`hit_count = COALESCE(hit_count, 0) + 1`, restricted to `service_role`) called from `recordCacheHit` in `src/lib/cache-hit.server.ts`.

## 2. Logical Responsibilities (`src/lib/diagram/`)

To keep the engine modular, portable (browser, SSR, Node CLI, MCP), and free of duplicated logic, responsibilities are organized under `src/lib/diagram/`:

1. **`types.ts`** — Zod-validated semantic model (`DiagramDocument`), 54 diagram type IDs, nodes, zones, edges, datasets, timelines, matrices, bitfields, animation config, design profiles, validation findings, and block registry JSON.
2. **`registry.ts`** — Single source of truth for all 54 diagram types: metadata, category, layout family, complexity budget, semantic pattern triggers, and sample presets.
3. **`tokens.ts`** — Design token engine: semantic color roles (`paper`, `paper-2`, `ink`, `ink-strong`, `muted`, `soft`, `rule`, `rule-solid`, `accent`, `accent-tint`, `link`), series palette, PyLens Neon & Editorial skins, light/dark themes, typography, geometry constants, and profile storage.
4. **`primitives.ts`** — Shared SVG primitives: orthogonal rounded connector router (`r=8`/`r=6`), bridge/hop crossing calculator, attach-point fanner, label mask generator, semantic node boxes, zone containers, and inline SVG icons (`database`, `api`, `user`, `server`, `external`, `queue`, `cache`, `shield`, etc.).
5. **`layouts/`** — Layout-family generators mapped cleanly across all 54 diagram types (graph/topology, sequence/lifeline, matrix/grid, chart/statistical, hierarchy/tree, timeline/schedule, specialized/axonometric) producing deterministic positioned geometry.
6. **`renderer.ts` & `render-memo.ts`** — Deterministic SVG + Standalone HTML renderer with CSS variables, static-first animation markup, and Block Registry JSON emitter. `createDiagramRenderMemo` (`render-memo.ts`) caches `renderAndValidateWithAutoFix` across geometry-neutral `title` edits (all diagram types except `loop`, which renders `title` inside the central hub) and patches `<title>`, `aria-label`, and `blockRegistry.title` in O(1); `DiagramStudio.tsx` also keeps title input state local and commits on blur/save/export.
7. **`validator.ts`** — Geometry validator (node overlaps, out-of-bounds, text overflow, diagonal/border-riding connectors, corner ports, crowded edges, intersections, clipped label masks, plus structured `customBounds` validation for chart/matrix/treemap/bitfield diagrams), WCAG contrast checker, accessibility checker, SVG/HTML safety sanitizer, and auto-fix loop.
8. **`importers/`** — Adapters for Mermaid, Draw.io XML (structural parsing via `fast-xml-parser` with `processEntities: false` and DOCTYPE/XXE rejection), Excalidraw JSON, and PlantUML into `DiagramDocument` with structured warnings/errors.
9. **`exporter.ts`** — Export service for Standalone HTML, SVG, PNG (configurable scale), PDF (print-ready / vector), and Block Registry JSON.
10. **`animation.ts`** — Static-first animation controller (`none`, `reveal`, `step`, `loop`) with `--motion-*` timing tokens and `prefers-reduced-motion` support.
11. **`ai.server.ts` & `diagram.functions.ts`** — Intent detection, type selection, semantic model synthesis via `ai-gateway.server.ts` + local NLP fallback, plus automated render-validate-fix cycle.
12. **`cli/` & `mcp-server.ts`** — Safe-path developer CLI and MCP server exposing `diagram_check`, `diagram_render`, `diagram_export`, and `diagram_doctor`.

## 3. Deterministic Rendering Contract

```
User Prompt / Import
  → Intent & Semantic Model (Zod-validated JSON)
  → Layout Family Generator (deterministic coordinates)
  → SVG/HTML Renderer (CSS tokens + shared primitives)
  → Validation Engine (geometry + WCAG + SVG safety)
  → Auto-Fix Pass (if findings exist)
  → Interactive Preview / Export
```

The LLM never emits raw unvalidated SVG/HTML; it produces structured `DiagramDocument` JSON, and the deterministic engine handles geometry, connectors, tokens, and safety.

## 4. Python Backend Architecture (`PYTHON_MIGRATION_PLAN.md`)

- **Implemented (Phases 1–6, `v1.6.0`+):** `backend/pyproject.toml` (`pydantic>=2.7.0`, `defusedxml>=0.7.1`, `fastapi>=0.115.0`, `httpx>=0.27.0`, `uvicorn>=0.30.0`, `resvg-py>=0.5.0`), `backend/app/` (`models/`, `diagrams/`, `ai/`, `api/`, `mcp/`, `cli/`), `.github/workflows/diagram-ci.yml`, `src/lib/diagram/python-api.ts` (typed HTTP client + `PYLENS_USE_PYTHON_DIAGRAMS` / `VITE_PYLENS_USE_PYTHON_DIAGRAMS` flag), `src/lib/diagram/dual-run.ts` (parity comparator), and feature-flagged integration in `src/lib/diagram/diagram.functions.ts` + `src/components/DiagramStudio.tsx`.
- **Production Deployment Contract (`backend/app/api/main.py`):** Runs as an independent ASGI service (`uvicorn app.api.main:app --host 0.0.0.0 --port ${PORT:-8000}`) with `debug=False`, validated explicit `PYLENS_CORS_ORIGINS` (no `*` wildcard), `PYLENS_MAX_BODY_BYTES` request-size guard (`413`), traceback-free `500` error handling, and `/health` readiness check (`54` registry types + `resvg_py`).
- **Retirement Status:** TypeScript diagram engine (`src/lib/diagram/*.ts`) is retained as the default and instant rollback path (`PYLENS_USE_PYTHON_DIAGRAMS=0`) while `DiagramStudio.tsx` continues using `createDiagramRenderMemo` and browser `<canvas>` PNG rasterization.
- **Boundary:** `DiagramStudio.tsx` retains React UI, `localStorage` saved diagrams/profiles, `MERMAID_HANDOFF_KEY`, `createDiagramRenderMemo` title-input isolation, and browser `<canvas>` PNG fallback; Python FastAPI + Pydantic v2 assumes schemas, 54-type/19-family layout, SVG/HTML rendering, geometry/a11y/safety validation, importers (`defusedxml` for Draw.io), exporters, AI generation/fallback, MCP, and CLI behind a feature-flagged bridge (`PYLENS_USE_PYTHON_DIAGRAMS`).
- **Preserved Existing Server Modules:** Python code analysis (`analyze-run.server.ts`, `local-analyzer.server.ts`, `optimizer.server.ts`, `test-generator.server.ts`, `codebase-analyzer.server.ts`) and Supabase `public.analyses` persistence remain unchanged.
