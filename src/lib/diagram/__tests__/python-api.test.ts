import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { compareDiagramResults } from "../dual-run.ts";
import { exportDiagram } from "../exporter.ts";
import { importDiagram } from "../importers.ts";
import { buildSampleDocument } from "../layouts.ts";
import {
  PythonApiError,
  autoFixDiagramViaPython,
  computeLayoutViaPython,
  exportDiagramViaPython,
  fetchDesignProfiles,
  fetchDiagramTypes,
  fetchPythonHealth,
  generateDiagramViaPython,
  importDiagramViaPython,
  isDualRunParityEnabled,
  isPythonDiagramsEnabled,
  renderDiagramViaPython,
  resolvePythonApiBaseUrl,
  validateDiagramViaPython,
} from "../python-api.ts";
import { DEFAULT_PROFILES } from "../tokens.ts";
import { renderAndValidateWithAutoFix } from "../validator.ts";

describe("Phase 6: Python API Client, Feature Flags & Dual-Run Parity", () => {
  it("defaults feature flags to disabled and rejects invalid values", () => {
    assert.equal(isPythonDiagramsEnabled({}), false);
    assert.equal(isPythonDiagramsEnabled({ PYLENS_USE_PYTHON_DIAGRAMS: "0" }), false);
    assert.equal(isPythonDiagramsEnabled({ PYLENS_USE_PYTHON_DIAGRAMS: "invalid" }), false);
    assert.equal(isPythonDiagramsEnabled({ PYLENS_USE_PYTHON_DIAGRAMS: "1" }), true);
    assert.equal(isPythonDiagramsEnabled({ VITE_PYLENS_USE_PYTHON_DIAGRAMS: "true" }), true);

    assert.equal(isDualRunParityEnabled({}), false);
    assert.equal(isDualRunParityEnabled({ PYLENS_DIAGRAM_DUAL_RUN: "1" }), true);
  });

  it("throws UNCONFIGURED when backend URL is missing", () => {
    assert.throws(
      () => resolvePythonApiBaseUrl(""),
      (err: unknown) => err instanceof PythonApiError && err.code === "UNCONFIGURED",
    );
  });

  it("calls all Python diagram endpoints and decodes binary exports", async () => {
    const doc = buildSampleDocument("architecture");
    const tsRendered = renderAndValidateWithAutoFix(doc, DEFAULT_PROFILES[0]);
    const tsPdf = exportDiagram(doc, DEFAULT_PROFILES[0], "pdf");
    const pdfB64 = Buffer.from(tsPdf.content as Uint8Array).toString("base64");

    const seenPaths: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = new URL(String(input));
      seenPaths.push(url.pathname + url.search);

      if (url.pathname === "/health") {
        return new Response(JSON.stringify({ ok: true, version: "1.5.0" }), { status: 200 });
      }
      if (url.pathname === "/api/diagrams/types") {
        return new Response(JSON.stringify({ types: [], total: 54 }), { status: 200 });
      }
      if (url.pathname === "/api/diagrams/profiles") {
        return new Response(
          JSON.stringify({
            profiles: DEFAULT_PROFILES,
            sizeDimensions: {},
            detailBudgets: {},
          }),
          { status: 200 },
        );
      }
      if (url.pathname === "/api/diagrams/generate") {
        return new Response(
          JSON.stringify({
            document: doc,
            intent: {
              selectedType: "architecture",
              confidence: 0.9,
              rationale: "ok",
              recommendOverviewSplit: false,
            },
            source: "local",
            svg: tsRendered.rendered.svg,
            html: tsRendered.rendered.html,
            blockRegistry: tsRendered.rendered.blockRegistry,
            report: tsRendered.report,
            appliedFixes: tsRendered.appliedFixes,
          }),
          { status: 200 },
        );
      }
      if (url.pathname === "/api/diagrams/layout") {
        return new Response(JSON.stringify(tsRendered.rendered.layout), { status: 200 });
      }
      if (url.pathname === "/api/diagrams/render" || url.pathname === "/api/diagrams/autofix") {
        return new Response(
          JSON.stringify({
            svg: tsRendered.rendered.svg,
            html: tsRendered.rendered.html,
            blockRegistry: tsRendered.rendered.blockRegistry,
            report: tsRendered.report,
            appliedFixes: tsRendered.appliedFixes,
          }),
          { status: 200 },
        );
      }
      if (url.pathname === "/api/diagrams/validate") {
        return new Response(JSON.stringify(tsRendered.report), { status: 200 });
      }
      if (url.pathname === "/api/diagrams/import") {
        return new Response(
          JSON.stringify({
            ok: true,
            preservedSource: "flowchart TD\nA-->B",
            warnings: [],
            errors: [],
            document: doc,
          }),
          { status: 200 },
        );
      }
      if (url.pathname === "/api/diagrams/export") {
        return new Response(
          JSON.stringify({
            format: "pdf",
            filename: tsPdf.filename,
            mimeType: tsPdf.mimeType,
            content: pdfB64,
            isBinary: true,
            blockRegistry: tsPdf.blockRegistry,
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ detail: "Not found" }), { status: 404 });
    };

    const opts = { baseUrl: "http://127.0.0.1:8000", fetchFn: mockFetch };
    assert.equal((await fetchPythonHealth(opts)).ok, true);
    assert.equal((await fetchDiagramTypes({ q: "seq" }, opts)).total, 54);
    assert.equal((await fetchDesignProfiles(opts)).profiles.length, 5);
    assert.equal((await generateDiagramViaPython({ prompt: "API to DB" }, opts)).source, "local");
    assert.equal((await computeLayoutViaPython(doc, DEFAULT_PROFILES[0], opts)).width, 1040);
    assert.equal((await renderDiagramViaPython(doc, DEFAULT_PROFILES[0], opts)).report.valid, true);
    assert.equal((await validateDiagramViaPython(doc, DEFAULT_PROFILES[0], opts)).valid, true);
    assert.equal(
      (await autoFixDiagramViaPython(doc, DEFAULT_PROFILES[0], opts)).report.valid,
      true,
    );
    assert.equal(
      (await importDiagramViaPython({ format: "mermaid", source: "flowchart TD\nA-->B" }, opts)).ok,
      true,
    );

    const exportedPdf = await exportDiagramViaPython(doc, DEFAULT_PROFILES[0], "pdf", opts);
    assert.ok(exportedPdf.content instanceof Uint8Array);
    assert.deepEqual(exportedPdf.content, tsPdf.content);
    assert.ok(seenPaths.includes("/api/diagrams/types?q=seq"));
  });

  it("handles HTTP errors, unavailable backend, and timeouts cleanly", async () => {
    const httpErrFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ detail: "Invalid diagram" }), { status: 422 });
    await assert.rejects(
      () => fetchPythonHealth({ baseUrl: "http://127.0.0.1:8000", fetchFn: httpErrFetch }),
      (err: unknown) =>
        err instanceof PythonApiError &&
        err.code === "HTTP_ERROR" &&
        err.status === 422 &&
        err.message === "Invalid diagram",
    );

    const offlineFetch: typeof fetch = async () => {
      throw new Error("ECONNREFUSED");
    };
    await assert.rejects(
      () => fetchPythonHealth({ baseUrl: "http://127.0.0.1:8000", fetchFn: offlineFetch }),
      (err: unknown) => err instanceof PythonApiError && err.code === "UNAVAILABLE",
    );

    const abortFetch: typeof fetch = async (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const e = new Error("Aborted");
          e.name = "AbortError";
          reject(e);
        });
      });
    await assert.rejects(
      () =>
        fetchPythonHealth({ baseUrl: "http://127.0.0.1:8000", timeoutMs: 20, fetchFn: abortFetch }),
      (err: unknown) => err instanceof PythonApiError && err.code === "TIMEOUT",
    );
  });

  it("compares TS and Python structures in dual-run parity mode", () => {
    const imported = importDiagram("mermaid", "flowchart TD\nA[Client] --> B[API]");
    const same = compareDiagramResults(
      "import",
      { ok: imported.ok, document: imported.document },
      { ok: imported.ok, document: imported.document },
      ["ok", "document"],
    );
    assert.equal(same.match, true);
    assert.equal(same.differences.length, 0);

    const diff = compareDiagramResults(
      "render",
      { svg: "<svg>1</svg>", score: 100 },
      { svg: "<svg>2</svg>", score: 100 },
      ["svg", "score"],
    );
    assert.equal(diff.match, false);
    assert.equal(diff.differences.length, 1);
    assert.equal(diff.differences[0].field, "svg");
  });
});
