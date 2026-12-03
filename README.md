# PyLens — AI Python Code Analysis & Diagram Design Studio

**PyLens** is a TanStack Start + React 19 + TypeScript developer workspace for AI-assisted Python code analysis, unit test generation, performance optimization, codebase mapping, and a native **54-Type Diagram Design Engine** inspired by [cathrynlavery/diagram-design](https://github.com/cathrynlavery/diagram-design) (MIT License).

## Features

- **Python Code Analysis** (`/`): Line-by-line explanations, Mermaid control-flow diagrams (with one-click handoff to Diagram Studio), auto-comments, bug detection, refactoring suggestions, and Big-O complexity.
- **Diagram Studio** (`/diagrams`):
  - **54 Diagram Types** across architecture, behavior/flow, data modeling, quantitative charts, planning, hierarchy, and specialized engineering.
  - **AI Diagram Intelligence**: Natural-language prompt → intent detection → semantic model → deterministic SVG/HTML rendering → automated validation & fix loop (uses `ai-gateway.server.ts` with deterministic offline fallback).
  - **Design System**: Light/dark skins (`PyLens Neon`, `PyLens Crisp`, `Editorial Light`, `Editorial Dark`, `Terminal Mono`), WCAG 4.5:1 auto-contrasted custom accents, size/detail presets, and saved project profiles.
  - **4-Format Import**: Mermaid, Draw.io XML, Excalidraw JSON, and PlantUML with source preservation and actionable errors.
  - **Validation Engine**: Checks overlapping nodes, text overflow, out-of-bounds elements, diagonal/crowded/intersecting connectors, clipped labels, accessibility metadata, WCAG contrast, and SVG XSS safety.
  - **Multi-Format Export**: Standalone HTML, sanitized SVG, configurable-scale PNG (1x–4x), PDF 1.4, and Block Registry JSON.
  - **Static-First Animation**: Optional `none`, `reveal`, `step`, and `loop` modes with `prefers-reduced-motion` support.
- **Developer & Agent Tooling**: CLI (`scripts/diagram-cli.ts`), stdio MCP server (`src/lib/diagram/mcp-server.ts`), and GitHub Actions CI validation (`.github/workflows/diagram-ci.yml`).

## Installation & Configuration

Requires **Node.js 22+** and **npm**.

```sh
npm install
npm run dev
```

### Optional Environment Variables

- `LOVABLE_API_KEY` / `OPENAI_API_KEY` / `GEMINI_API_KEY`: Enables AI Gateway model generation (`google/gemini-3.6-flash`). Without a key, PyLens automatically uses its deterministic local analysis and diagram engines.
- `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`: Enables Supabase analysis caching.
- `PYLENS_USE_PYTHON_DIAGRAMS` / `VITE_PYLENS_USE_PYTHON_DIAGRAMS` (default `0`): Set to `1` with `PYLENS_PYTHON_API_URL` / `VITE_PYLENS_API_URL` (e.g. `http://127.0.0.1:8000`) to route Diagram Studio and server functions to the FastAPI backend in `backend/`. Set back to `0` for instant rollback to the TypeScript engine.

### Python Backend Production Deployment (`backend/`)

Requires **Python 3.12–3.14** (`requires-python = ">=3.12,<3.15"`). Install dependencies from `backend/` (`pip install -e .`) and start the ASGI server:

```sh
cd backend
uvicorn app.api.main:app --host 0.0.0.0 --port ${PORT:-8000}
```

- `PYLENS_CORS_ORIGINS`: Comma-separated explicit `http://` or `https://` origins (wildcard `*` is rejected at startup).
- `PYLENS_MAX_BODY_BYTES` (default `2097152` / 2 MiB, minimum `1024`): Maximum HTTP request payload size (`413` when exceeded).
- `GET /health`: Readiness/liveness check verifying all 54 diagram types and `resvg_py` PNG rasterizer availability (`200` `{"ok": true, "version": "1.5.0"}` or `503`).

## Usage & Verification Commands

```sh
npm test               # Run all diagram engine unit & integration tests
npm run diagram:doctor # Verify diagram engine environment health
npm run diagram:check -- <file> # Validate a diagram JSON/SVG/HTML file
npm run diagram:mcp    # Start stdio MCP server (diagram_check, diagram_render, diagram_export, diagram_doctor)
npx tsc --noEmit       # TypeScript typecheck
npm run build          # Production TanStack Start + Vite build
```

## Limitations & Troubleshooting

- **Client-side PNG Rasterization**: Browser PNG export uses HTML5 Canvas (`renderSvgToPngBlob`); in headless Node CLI mode, export SVG, HTML, PDF, or Block Registry JSON.
- **Offline Persistence**: Saved diagrams and custom design profiles in Diagram Studio persist in `localStorage` so they work without requiring a live Supabase database.
- **Path Safety**: CLI and MCP file tools reject any path that escapes the workspace root (`..` traversal).

## Documentation

- [PRD.md](PRD.md) · [ARCHITECTURE.md](ARCHITECTURE.md) · [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) · [TASKS.md](TASKS.md) · [TESTING.md](TESTING.md) · [CHANGELOG.md](CHANGELOG.md) · [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)
