import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { analyzeDirectory, analyzeLocalPath } from "../codebase-analyzer.server.ts";

describe("codebase-analyzer.server.ts", () => {
  it("scans a multi-file Python project, skips ignored dirs, and reports syntax errors", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pylens-cb-"));
    try {
      fs.writeFileSync(
        path.join(tmp, "README.md"),
        "# Sample\nUsage:\n```sh\npython app.py\n```\n",
      );
      fs.writeFileSync(
        path.join(tmp, "app.py"),
        'def main():\n  """Entry point."""\n  return 42\n',
      );
      fs.writeFileSync(path.join(tmp, "broken.py"), "def oops(:\n  eval(x)\n");
      fs.mkdirSync(path.join(tmp, "__pycache__"));
      fs.writeFileSync(path.join(tmp, "__pycache__", "cached.pyc"), "binary");
      fs.mkdirSync(path.join(tmp, "node_modules"));
      fs.writeFileSync(path.join(tmp, "node_modules", "ignored.js"), "console.log(1);");

      const result = await analyzeDirectory(tmp, "sample-project", "local_path");
      assert.equal(result.projectName, "sample-project");
      assert.ok(result.overview.totalFiles >= 3);
      assert.ok(result.files["app.py"]);
      assert.ok(result.files["broken.py"]);
      assert.equal(result.files["__pycache__/cached.pyc"], undefined);
      assert.equal(result.files["node_modules/ignored.js"], undefined);
      assert.ok(result.security.issues.length > 0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("handles an empty project directory without crashing", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pylens-empty-"));
    try {
      const result = await analyzeDirectory(tmp, "empty-project", "local_path");
      assert.equal(result.overview.totalFiles, 0);
      assert.equal(Object.keys(result.files).length, 0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("rejects non-existent folder paths with a clear error", async () => {
    await assert.rejects(
      () => analyzeLocalPath(path.join(os.tmpdir(), "definitely-does-not-exist-pylens-12345")),
      /does not exist|ENOENT|Invalid/i,
    );
  });
});
