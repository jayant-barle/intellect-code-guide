# PyLens — Diagram Design Engine Integration PRD

**Version:** 0.2.0  
**Status:** Active Implementation  
**Reference:** [cathrynlavery/diagram-design](https://github.com/cathrynlavery/diagram-design) (MIT License)

## 1. Overview

Extend **PyLens** (the TanStack Start + React + AI code analysis workspace) with a native, deterministic, editorial-grade **Diagram Design Engine** inspired by `cathrynlavery/diagram-design`. Instead of relying solely on Mermaid.js for flowcharts, PyLens gains a full 54-type diagramming studio with natural-language AI generation, centralized design tokens, 4-format import, automated geometry/accessibility validation, optional static-first animation, multi-format export, and developer/MCP tooling.

## 2. Goals & Non-Goals

### Goals

- Support all **54 diagram types** from `cathrynlavery/diagram-design` via shared primitives and layout-family generators.
- Provide **AI Diagram Intelligence** (Intent → Type Selection → Semantic Model → Layout → SVG/HTML → Validation → Preview) using PyLens's existing `ai-gateway.server.ts` with a deterministic local fallback.
- Implement a **Design System** with light/dark themes, custom accent colors, semantic node styling, icons (database, API, user, server, external), arrow styles, size/detail presets, and saved project profiles.
- Support **Import** from Mermaid, Draw.io (`.drawio`/XML), Excalidraw (`.excalidraw`/JSON), and PlantUML (`.puml`).
- Implement a **Validation Engine** checking node overlaps, text overflow, out-of-bounds elements, connector attachments, intersections, clipped labels, crowded connections, WCAG contrast/accessibility, and SVG/HTML safety, with an automated render-review-fix cycle.
- Support **Export** to Interactive Preview, Standalone HTML, SVG, PNG (configurable scale), PDF, and structured Block Registry JSON.
- Support **Optional Animation** (`none`, `reveal`, `step`, `loop`) with `prefers-reduced-motion` accessibility and complete static-first rendering.
- Integrate natively into PyLens UI (`/diagrams` route + sidebar + MermaidChart upgrade) and expose CLI/MCP tools (`diagram-check`, `diagram-render`, `diagram-export`, `diagram-doctor`).

### Non-Goals

- Creating a separate standalone frontend application.
- Replacing PyLens's existing Python analysis, optimizer, test generator, or codebase analyzer routes.
- Introducing paid external AI APIs outside PyLens's existing provider configuration.

## 3. Acceptance Criteria

1. All 54 diagram types are registered, selectable, and render deterministically to clean SVG/HTML.
2. Natural-language prompt generation works with AI Gateway and offline fallback.
3. Light/dark themes, custom accents, and saved design profiles persist and style diagrams accurately.
4. Mermaid, Draw.io, Excalidraw, and PlantUML imports parse into semantic models with actionable errors.
5. Geometry, contrast, accessibility, and SVG safety validators detect defects and drive auto-fix.
6. HTML, SVG, PNG, PDF, and Block Registry JSON exports preserve layout and typography.
7. Animation modes (`none`, `reveal`, `step`, `loop`) respect `prefers-reduced-motion` and never break static rendering.
8. All existing PyLens features and builds remain intact.
