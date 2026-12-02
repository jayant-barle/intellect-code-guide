import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { recordCacheHit, type CacheHitRpcClient } from "../cache-hit.server.ts";

describe("TASK 02: Atomic Analysis Cache Hit Counting", () => {
  it("increments hit_count by exactly one per cache hit via RPC", async () => {
    let dbHitCount = 1;
    const calls: Array<{ fn: string; target_id: string }> = [];

    const mockClient: CacheHitRpcClient = {
      async rpc(fn, args) {
        calls.push({ fn, target_id: args.target_id });
        dbHitCount += 1;
        return { data: dbHitCount, error: null };
      },
    };

    const first = await recordCacheHit(mockClient, "uuid-123");
    assert.deepEqual(first, { incremented: true, hitCount: 2 });

    const second = await recordCacheHit(mockClient, "uuid-123");
    assert.deepEqual(second, { incremented: true, hitCount: 3 });

    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0], { fn: "increment_analysis_hit", target_id: "uuid-123" });
  });

  it("handles RPC errors explicitly without reporting success", async () => {
    const failingClient: CacheHitRpcClient = {
      async rpc() {
        return {
          data: null,
          error: { message: "permission denied for function increment_analysis_hit" },
        };
      },
    };

    const res = await recordCacheHit(failingClient, "uuid-123");
    assert.equal(res.incremented, false);
    assert.ok(res.error?.includes("permission denied"));
  });

  it("handles missing record (null data) without reporting success", async () => {
    const emptyClient: CacheHitRpcClient = {
      async rpc() {
        return { data: null, error: null };
      },
    };

    const res = await recordCacheHit(emptyClient, "missing-uuid");
    assert.equal(res.incremented, false);
    assert.ok(res.error?.includes("not found"));
  });

  it("removes the old read-then-write hit_count pattern from analyze.functions.ts", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/analyze.functions.ts"),
      "utf8",
    );
    assert.ok(
      !src.includes("cached.hit_count"),
      "Old read-then-write cached.hit_count still present",
    );
    assert.ok(src.includes("recordCacheHit"), "Expected atomic recordCacheHit usage");
  });
});
