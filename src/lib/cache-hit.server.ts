export interface CacheHitRpcClient {
  rpc: (
    fn: "increment_analysis_hit",
    args: { target_id: string },
  ) => PromiseLike<{ data: number | null; error: { message: string } | null }>;
}

export interface CacheHitResult {
  incremented: boolean;
  hitCount?: number;
  error?: string;
}

/**
 * Atomically increments analyses.hit_count via the PostgreSQL RPC `increment_analysis_hit`.
 */
export async function recordCacheHit(
  client: CacheHitRpcClient,
  targetId: string,
): Promise<CacheHitResult> {
  const { data, error } = await client.rpc("increment_analysis_hit", { target_id: targetId });
  if (error) {
    console.warn("[Database] Atomic hit_count increment failed:", error.message);
    return { incremented: false, error: error.message };
  }
  if (typeof data !== "number") {
    return { incremented: false, error: "Cache record not found for hit_count increment." };
  }
  return { incremented: true, hitCount: data };
}
