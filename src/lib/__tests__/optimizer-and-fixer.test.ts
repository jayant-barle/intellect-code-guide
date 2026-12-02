import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { analyzePerformanceAst, optimizePythonCode } from "../optimizer.server.ts";
import { applyAllBugs, applyBugFix, applyImprovement } from "../code-fixer.ts";

describe("optimizer.server.ts (local Python AST & fallback)", () => {
  it("detects nested loop O(n^2) bottleneck and generates local optimization", async () => {
    const prevKey = process.env["LOVABLE_API_KEY"];
    delete process.env["LOVABLE_API_KEY"];
    try {
      const code = `def has_dup(arr):\n  for i in range(len(arr)):\n    for j in range(i + 1, len(arr)):\n      if arr[i] == arr[j]:\n        return True\n  return False`;
      const ast = await analyzePerformanceAst(code);
      assert.equal(ast.valid, true);
      assert.ok(ast.issues.length > 0);

      const opt = await optimizePythonCode(code);
      assert.equal(opt.valid, true);
      assert.ok(opt.optimizedCode.length > 0);
      assert.ok(opt.complexity.currentTime.length > 0);
    } finally {
      if (prevKey) process.env["LOVABLE_API_KEY"] = prevKey;
    }
  });

  it("returns invalid result on Python syntax error without crashing", async () => {
    const res = await optimizePythonCode("def broken(:\n  return 1");
    assert.equal(res.valid, false);
    assert.ok(res.syntaxError);
  });
});

describe("code-fixer.ts (patching & preservation)", () => {
  it("applies exact and indentation-preserving patches while preserving unrelated code", () => {
    const src = `def greet():\n    x = 1\n    if x == None:\n        return "hi"\n    return "bye"`;
    const applied = applyImprovement(src, "if x == None:", "if x is None:");
    assert.equal(applied.success, true);
    assert.ok(applied.newCode.includes("if x is None:"));
    assert.ok(applied.newCode.includes('return "bye"'));
  });

  it("rejects empty or non-matching patches safely", () => {
    const src = "x = 1\ny = 2";
    const emptyPatch = applyImprovement(src, "", "x = 2");
    assert.equal(emptyPatch.success, false);
    assert.equal(emptyPatch.newCode, src);

    const missingPatch = applyImprovement(src, "z = 99", "z = 0");
    assert.equal(missingPatch.success, false);
    assert.equal(missingPatch.newCode, src);

    const outOfRangeBug = applyBugFix(src, 99, "z = 0");
    assert.equal(outOfRangeBug.success, false);
    assert.equal(outOfRangeBug.newCode, src);
  });

  it("applies multiple bug fixes cleanly via applyAllBugs", () => {
    const src = `def f(a=[]):\n  if a == None:\n    return 0\n  return len(a)`;
    const { newCode, count } = applyAllBugs(src, [
      {
        title: "Use is None",
        severity: "low",
        category: "logic",
        line: 2,
        cause: "Identity comparison",
        fix: "Use is None",
        before: "if a == None:",
        after: "if a is None:",
      },
    ]);
    assert.equal(count, 1);
    assert.ok(newCode.includes("if a is None:"));
    assert.ok(newCode.includes("return len(a)"));
  });
});
