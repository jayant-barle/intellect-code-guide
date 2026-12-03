import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { executeInFlight } from "../analyze.functions.ts";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("Task 16: In-flight AI analysis request deduplication", () => {
  it("Test 1: deduplicates 5 simultaneous identical requests into 1 AI call", async () => {
    const registry = new Map<string, Promise<{ summary: string }>>();
    const gate = deferred<{ summary: string }>();
    let aiCalls = 0;

    const run = () =>
      executeInFlight(registry, "hash-same", () => {
        aiCalls++;
        return gate.promise;
      });

    const pending = [run(), run(), run(), run(), run()];
    assert.equal(aiCalls, 1);
    assert.equal(registry.size, 1);

    const expected = { summary: "ok" };
    gate.resolve(expected);
    const results = await Promise.all(pending);

    assert.equal(aiCalls, 1);
    assert.equal(registry.size, 0);
    for (const r of results) {
      assert.deepEqual(r, expected);
    }
  });

  it("Test 2: does not deduplicate simultaneous requests with different code hashes", async () => {
    const registry = new Map<string, Promise<string>>();
    const d1 = deferred<string>();
    const d2 = deferred<string>();
    let calls = 0;

    const p1 = executeInFlight(registry, "hash-a", () => {
      calls++;
      return d1.promise;
    });
    const p2 = executeInFlight(registry, "hash-b", () => {
      calls++;
      return d2.promise;
    });

    assert.equal(calls, 2);
    assert.equal(registry.size, 2);

    d1.resolve("result-a");
    d2.resolve("result-b");
    assert.deepEqual(await Promise.all([p1, p2]), ["result-a", "result-b"]);
    assert.equal(registry.size, 0);
  });

  it("Test 3: propagates rejection to all waiting callers, cleans up, and allows retry", async () => {
    const registry = new Map<string, Promise<string>>();
    const gate = deferred<string>();
    let calls = 0;

    const p1 = executeInFlight(registry, "hash-fail", () => {
      calls++;
      return gate.promise;
    });
    const p2 = executeInFlight(registry, "hash-fail", () => {
      calls++;
      return gate.promise;
    });

    gate.reject(new Error("AI gateway 502"));
    await assert.rejects(p1, /AI gateway 502/);
    await assert.rejects(p2, /AI gateway 502/);
    assert.equal(calls, 1);
    assert.equal(registry.size, 0);

    const retry = await executeInFlight(registry, "hash-fail", async () => {
      calls++;
      return "recovered";
    });
    assert.equal(retry, "recovered");
    assert.equal(calls, 2);
    assert.equal(registry.size, 0);
  });

  it("Test 4: preserves cache hit behavior after an in-flight request completes", async () => {
    const registry = new Map<string, Promise<string>>();
    const cache = new Map<string, string>();
    let aiCalls = 0;

    const analyzeWithMockCache = async (
      hash: string,
    ): Promise<{ result: string; cached: boolean }> => {
      const hit = cache.get(hash);
      if (hit !== undefined) return { result: hit, cached: true };
      const result = await executeInFlight(registry, hash, async () => {
        aiCalls++;
        const generated = `analysis:${hash}`;
        cache.set(hash, generated);
        return generated;
      });
      return { result, cached: false };
    };

    const first = await analyzeWithMockCache("hash-1");
    assert.deepEqual(first, { result: "analysis:hash-1", cached: false });
    assert.equal(aiCalls, 1);

    const second = await analyzeWithMockCache("hash-1");
    assert.deepEqual(second, { result: "analysis:hash-1", cached: true });
    assert.equal(aiCalls, 1);
  });

  it("Test 5: older promise cleanup never deletes a newer promise under the same key", async () => {
    const registry = new Map<string, Promise<string>>();
    const oldGate = deferred<string>();
    const newGate = deferred<string>();

    const oldPromise = executeInFlight(registry, "hash-race", () => oldGate.promise);
    // Simulate a newer entry replacing the key before oldPromise's finally runs
    registry.set("hash-race", newGate.promise);

    oldGate.resolve("old");
    await oldPromise;

    assert.equal(registry.get("hash-race"), newGate.promise);
    newGate.resolve("new");
  });
});
