import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  analyzePythonAst,
  auditCodeSecurity,
  generateLocalPytestSuite,
  generateUnitTests,
} from "../test-generator.server.ts";

describe("test-generator.server.ts", () => {
  it("analyzes valid Python functions and generates pytest suite locally", async () => {
    const prevKey = process.env["LOVABLE_API_KEY"];
    delete process.env["LOVABLE_API_KEY"];
    try {
      const code = `def multiply(a: int, b: int) -> int:\n  return a * b`;
      const ast = await analyzePythonAst(code);
      assert.equal(ast.valid, true);
      assert.equal(ast.functions.length, 1);
      assert.equal(ast.functions[0].name, "multiply");

      const suite = await generateUnitTests(code, ast);
      assert.ok(suite.pytestCode.includes("def test_multiply_"));
      assert.ok(suite.testCases.length >= 3);
      assert.ok(suite.pytestCode.includes("assert "));
    } finally {
      if (prevKey) process.env["LOVABLE_API_KEY"] = prevKey;
    }
  });

  it("rejects syntax-invalid Python code when generating unit tests", async () => {
    await assert.rejects(() => generateUnitTests("def bad(:\n  pass"), /syntax error/i);
  });

  it("handles empty Python input gracefully", async () => {
    const ast = await analyzePythonAst("");
    assert.equal(ast.valid, false);
    await assert.rejects(() => generateUnitTests("", ast), /syntax error/i);
  });

  it("blocks unsafe dynamic execution patterns in auditCodeSecurity", () => {
    const unsafeSub = auditCodeSecurity("import subprocess\nsubprocess.run(['ls'])");
    assert.equal(unsafeSub.safe, false);

    const unsafeSys = auditCodeSecurity("import os\nos.system('rm -rf /')");
    assert.equal(unsafeSys.safe, false);

    const safe = auditCodeSecurity("def add(a, b):\n  return a + b");
    assert.equal(safe.safe, true);
  });
});
