# Phase 2 Implementation Notes (`v1.2.0`)

## Ponytail Skill Inspection & Application

- **Skill Location:** `C:\Users\jayan\.agents\skills\ponytail\SKILL.md` (52 lines; no additional files in directory).
- **Skill Scope:** Ponytail is a general engineering-discipline skill ("smallest change that fully solves the task", reuse existing patterns/stdlib, no speculative wrappers or extra dependencies, leave self-checks, report skipped/not-checked items). It does **not** define diagram-specific design workflows; all diagram layout, SVG primitive, animation, and rendering rules came directly from the PyLens TypeScript source of truth (`src/lib/diagram/{primitives,layouts,animation,renderer}.ts`).
- **How Applied in Phase 2:**
  1. Reused Phase 1 Pydantic models and `tokens.py` directly without duplicate DTOs or extra dependencies (pure Python stdlib `math` + string formatting).
  2. Split the 1,482-line `layouts.ts` cleanly into `layouts/{__init__.py,graph.py,charts.py,specialized.py}` matching `PYTHON_MIGRATION_PLAN.md` while keeping the single `compute_diagram_layout` and `build_sample_document` entrypoints.
  3. Matched JS `Math.round` (`_js_round`) and JS number formatting (`fmt_num`) so all 54 diagram types produce byte-for-byte identical `LayoutResult`, `svg`, and `html` output against TypeScript (`test_phase2_ts_parity.py`).
