import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildAnalysisPrompt, hashCode, parseJsonResponse } from "../analyze-run.server.ts";
import { analyzePythonLocally } from "../local-analyzer.server.ts";

describe("analyze-run.server.ts", () => {
  it("builds structured prompt containing the Python snippet", () => {
    const prompt = buildAnalysisPrompt("def add(a, b):\n  return a + b");
    assert.ok(prompt.includes("def add(a, b):"));
    assert.ok(prompt.includes('"mermaid_chart"'));
  });

  it("parses plain JSON and markdown-fenced JSON responses", () => {
    const plain = parseJsonResponse('{"ok":true,"count":3}');
    assert.deepEqual(plain, { ok: true, count: 3 });

    const fenced = parseJsonResponse('```json\n{"summary":"done"}\n```');
    assert.deepEqual(fenced, { summary: "done" });

    const noisy = parseJsonResponse('Here is the result:\n{"bugs":[]}\nThanks!');
    assert.deepEqual(noisy, { bugs: [] });
  });

  it("throws on malformed or empty JSON output", () => {
    assert.throws(() => parseJsonResponse(""), /non-JSON/i);
    assert.throws(() => parseJsonResponse("not json at all"), /non-JSON/i);
    assert.throws(() => parseJsonResponse("{bad json: }"));
  });

  it("hashes code deterministically with SHA-256", async () => {
    const h1 = await hashCode("x = 1");
    const h2 = await hashCode("x = 1");
    const h3 = await hashCode("x = 2");
    assert.equal(h1, h2);
    assert.notEqual(h1, h3);
    assert.equal(h1.length, 64);
  });
});

describe("local-analyzer.server.ts", () => {
  it("analyzes valid Python code with explanation, flowchart, and Big-O complexity", () => {
    const code = `def two_sum(nums, target):\n  for i in range(len(nums)):\n    for j in range(i + 1, len(nums)):\n      if nums[i] + nums[j] == target:\n        return [i, j]\n  return []`;
    const res = analyzePythonLocally(code);
    assert.ok(res.explanation.length >= 5);
    assert.ok(res.mermaid_chart.startsWith("flowchart TD"));
    assert.ok(res.commented_code.includes("#"));
    assert.ok(res.complexity.time.includes("O("));
    assert.ok(res.complexity.space.includes("O("));
  });

  it("detects common Python bugs (mutable default, 2D list aliasing, bare except)", () => {
    const buggy = `def bad(items=[]):\n  grid = [[0] * 3] * 3\n  try:\n    x = 1 / 0\n  except:\n    pass\n  return items, grid`;
    const res = analyzePythonLocally(buggy);
    assert.ok(res.bugs.length >= 2);
  });

  it("handles empty input and unusual/incomplete syntax without crashing", () => {
    const empty = analyzePythonLocally("");
    assert.equal(empty.explanation.length, 0);
    assert.ok(empty.mermaid_chart.startsWith("flowchart TD"));

    const broken = analyzePythonLocally("def broken(:\n  @@@ invalid");
    assert.ok(Array.isArray(broken.explanation));
    assert.ok(typeof broken.complexity.time === "string");
  });
});
