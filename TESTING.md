# Testing Guide — PyLens Diagram Design Engine

## Test Runner

Tests use Node.js 22 native test runner with TypeScript type stripping:

```sh
npm test
```

Individual test suites can be run with:

```sh
node --experimental-strip-types --test src/lib/diagram/__tests__/*.test.ts
```

## Coverage Matrix

| Area | Test File | What Is Verified |
|---|---|---|
| Type Registry & Tokens | `milestone1.test.ts` | All 54 types present, unique IDs, valid categories/families, Zod schema parsing, WCAG contrast of default skins, profile serialization |
| Primitives & 54-Type Rendering | `milestone2.test.ts` | Orthogonal connector routing, attach-point fanning, deterministic SVG/HTML output for all 54 types, large-diagram handling |
| Validation & Auto-Fix | `milestone3.test.ts` | Node overlap detection, out-of-bounds, text overflow, diagonal/crowded/intersecting arrows, clipped labels, SVG XSS safety, auto-fix convergence |
| Import & Export | `milestone4.test.ts` | Mermaid, Draw.io, Excalidraw, PlantUML adapters + error handling; HTML, SVG, PNG, PDF, Block Registry JSON exports |
| AI & Server Integration | `milestone5.test.ts` | Intent detection, type selection, local fallback generation, server function validation & persistence |
| CLI & MCP Tools | `milestone7.test.ts` | `diagram-check`, `diagram-render`, `diagram-export`, `diagram-doctor`, path-traversal rejection |

## Build & Type Verification

```sh
npx tsc --noEmit
npm run lint
npm run build
```
