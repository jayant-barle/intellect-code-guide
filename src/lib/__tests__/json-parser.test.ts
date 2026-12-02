import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseJsonResponse } from "../json-parser.server.ts";
import { parseJsonResponse as reExportedParseJson } from "../analyze-run.server.ts";

describe("TASK 07: Centralized AI JSON Response Parser", () => {
  it("parses plain valid JSON", () => {
    const out = parseJsonResponse<{ ok: boolean; count: number }>('{"ok":true,"count":2}');
    assert.deepEqual(out, { ok: true, count: 2 });
  });

  it("parses markdown-fenced JSON without language tag", () => {
    const out = parseJsonResponse<{ name: string }>('```\n{"name":"pylens"}\n```');
    assert.deepEqual(out, { name: "pylens" });
  });

  it("parses fenced JSON with json language identifier", () => {
    const out = parseJsonResponse<{ items: number[] }>('  ```json\n{"items":[1,2,3]}\n```  ');
    assert.deepEqual(out, { items: [1, 2, 3] });
  });

  it("extracts JSON wrapped in surrounding explanatory text", () => {
    const out = parseJsonResponse<{ status: string }>(
      'Here is the structured analysis:\n{"status":"ok"}\nLet me know if you need more.',
    );
    assert.deepEqual(out, { status: "ok" });
  });

  it("throws on empty, non-JSON, or malformed JSON responses", () => {
    assert.throws(() => parseJsonResponse(""), /non-JSON/i);
    assert.throws(() => parseJsonResponse("   "), /non-JSON/i);
    assert.throws(() => parseJsonResponse("No JSON object here"), /non-JSON/i);
    assert.throws(() => parseJsonResponse("{bad: json}"));
  });

  it("preserves backward-compatible re-export from analyze-run.server.ts", () => {
    assert.equal(reExportedParseJson, parseJsonResponse);
  });
});
