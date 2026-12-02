# Phase 6 Integration & Dual-Run Parity Report (`v1.6.0`)

**Milestone:** `v1.6.0` (Feature-Flagged React + TanStack Start Integration)  
**Feature Flag Default:** `PYLENS_USE_PYTHON_DIAGRAMS=0` / `VITE_PYLENS_USE_PYTHON_DIAGRAMS=0` (TypeScript engine remains default; Python enabled only when explicitly set to `"1"` or `"true"`).

---

## 1. TypeScript-to-Python Migration Mapping & Fallback Policy

| Operation                             | TypeScript Function                             | Python API Endpoint                     | Frontend / Server Caller                                          | Fallback Policy when Python Selected                                                                  | Parity Verified                    |
| ------------------------------------- | ----------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Registry discovery                    | `ALL_DIAGRAM_TYPES`, `getDiagramType`           | `GET /api/diagrams/types`               | `DiagramStudio.tsx`, `python-api.ts`                              | Safe fallback to bundled `ALL_DIAGRAM_TYPES`                                                          | `54/54` types match                |
| Profile discovery                     | `DEFAULT_PROFILES`                              | `GET /api/diagrams/profiles`            | `DiagramStudio.tsx`, `python-api.ts`                              | Safe fallback to bundled `DEFAULT_PROFILES`                                                           | `5/5` profiles match               |
| Layout calculation                    | `computeDiagramLayout`                          | `POST /api/diagrams/layout`             | `python-api.ts`                                                   | Safe fallback if doc unchanged; Studio uses `renderMemo` locally                                      | `layoutMatch: true`                |
| SVG/HTML rendering + auto-fix         | `renderDiagram`, `renderAndValidateWithAutoFix` | `POST /api/diagrams/render`, `/autofix` | `diagram.functions.ts` (`renderDiagramFn`)                        | Surface error if enabled; `DiagramStudio.tsx` keeps `createDiagramRenderMemo` for live title/UI edits | `renderMatch: true`                |
| Validation                            | `validateDiagram`                               | `POST /api/diagrams/validate`           | `python-api.ts`                                                   | Surface error; local `renderMemo` remains intact                                                      | `54/54` reports match              |
| Import                                | `importDiagram`                                 | `POST /api/diagrams/import`             | `diagram.functions.ts` (`importDiagramFn`), `DiagramStudio.tsx`   | Preserve user input (`importSource`), surface error, no silent engine switch                          | `importMatch: true`                |
| Export (`html`, `svg`, `json`, `pdf`) | `exportDiagram`                                 | `POST /api/diagrams/export`             | `DiagramStudio.tsx` (`handleExport`), `python-api.ts`             | Surface error, preserve edits; `png` remains client `<canvas>` (`renderSvgToPngBlob`)                 | `pdfMatch: true`                   |
| AI generation                         | `generateDiagramFromPrompt`                     | `POST /api/diagrams/generate`           | `diagram.functions.ts` (`generateDiagramFn`), `DiagramStudio.tsx` | Surface error; never auto-retry AI on TS to avoid double-charging                                     | `genSource: local` + intent parity |

---

## 2. Live Dual-Run Parity Verification (`uvicorn` + `python-api.ts` + `dual-run.ts`)

Tested against a live local `uvicorn app.api.main:app` instance (`127.0.0.1:18000`) using `src/lib/diagram/python-api.ts` and `src/lib/diagram/dual-run.ts`:

- `GET /health`: `{"ok": true, "version": "1.5.0"}`
- `GET /api/diagrams/types`: `totalTypes: 54`
- `GET /api/diagrams/profiles`: `totalProfiles: 5`
- `POST /api/diagrams/layout`: `layoutMatch: true`
- `POST /api/diagrams/render`: `renderMatch: true`
- `POST /api/diagrams/validate`: `valValid: true`
- `POST /api/diagrams/import`: `importMatch: true`
- `POST /api/diagrams/export` (`pdf`): `pdfMatch: true`

---

## 3. TypeScript Retirement Readiness Assessment

Per Phase 6 retirement criteria, **the TypeScript diagram engine is RETAINED at `v1.6.0`** (not deleted):

1. `DiagramStudio.tsx` still uses synchronous client-side `createDiagramRenderMemo` and `buildSampleDocument` for zero-latency interactive editing and title-keystroke optimization.
2. Client-side PNG rasterization (`renderSvgToPngBlob`) requires browser DOM `<canvas>`.
3. Production deployment hosts the React/Nitro frontend separately from a persistent Python FastAPI service (`VITE_PYLENS_API_URL` / `PYLENS_PYTHON_API_URL`), and keeping `src/lib/diagram/*.ts` provides an instant zero-downtime rollback (`PYLENS_USE_PYTHON_DIAGRAMS=0`).
