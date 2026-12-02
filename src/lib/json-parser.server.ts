/**
 * Parses JSON from LLM text output, stripping optional markdown code fences
 * and falling back to outer-brace extraction when explanatory prose wraps the payload.
 */
export function parseJsonResponse<T = Record<string, unknown>>(text: string): T {
  const cleaned = text
    .replace(/^\s*```(?:json)?/i, "")
    .replace(/```\s*$/, "")
    .trim();

  if (!cleaned) {
    throw new Error("Model returned non-JSON output");
  }

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start === -1 || end <= start) {
      throw new Error("Model returned non-JSON output");
    }
    return JSON.parse(cleaned.slice(start, end + 1)) as T;
  }
}
