export interface ParityDifference {
  field: string;
  tsValue: unknown;
  pyValue: unknown;
}

export interface DualRunParityReport {
  operation: string;
  match: boolean;
  differences: ParityDifference[];
}

function stableNormalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stableNormalize);
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      const entry = record[key];
      if (entry !== undefined && entry !== null) {
        sorted[key] = stableNormalize(entry);
      }
    }
    return sorted;
  }
  return value;
}

function deepEqualNormalized(a: unknown, b: unknown): boolean {
  return JSON.stringify(stableNormalize(a)) === JSON.stringify(stableNormalize(b));
}

export function compareDiagramResults(
  operation: string,
  tsOutput: Record<string, unknown>,
  pyOutput: Record<string, unknown>,
  fields: string[],
): DualRunParityReport {
  const differences: ParityDifference[] = [];

  for (const field of fields) {
    const tsVal = tsOutput[field];
    const pyVal = pyOutput[field];
    if (!deepEqualNormalized(tsVal, pyVal)) {
      differences.push({ field, tsValue: tsVal, pyValue: pyVal });
    }
  }

  return {
    operation,
    match: differences.length === 0,
    differences,
  };
}
