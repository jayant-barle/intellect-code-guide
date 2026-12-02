import type { IntentResult } from "./ai.server.ts";
import type { ExportFormat, ExportResult } from "./exporter.ts";
import type { ImportFormat, ImportResult } from "./importers.ts";
import type { DiagramTypeMeta } from "./registry.ts";
import type {
  BlockRegistry,
  DesignProfile,
  DiagramCategory,
  DiagramDocument,
  DiagramTypeId,
  LayoutResult,
  ValidationReport,
} from "./types.ts";

export type PythonApiErrorCode = "UNCONFIGURED" | "TIMEOUT" | "UNAVAILABLE" | "HTTP_ERROR";

export class PythonApiError extends Error {
  readonly code: PythonApiErrorCode;
  readonly status?: number;

  constructor(message: string, code: PythonApiErrorCode, status?: number) {
    super(message);
    this.name = "PythonApiError";
    this.code = code;
    this.status = status;
  }
}

export interface PythonClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

export interface GenerateApiResponse {
  document: DiagramDocument;
  intent: IntentResult;
  source: "ai" | "local";
  svg: string;
  html: string;
  blockRegistry: BlockRegistry;
  report: ValidationReport;
  appliedFixes: string[];
}

export interface RenderApiResponse {
  svg: string;
  html: string;
  blockRegistry: BlockRegistry;
  report: ValidationReport;
  appliedFixes: string[];
}

export interface ImportApiResponse {
  ok: boolean;
  preservedSource: string;
  warnings: string[];
  errors: string[];
  document?: DiagramDocument;
  svg?: string;
  html?: string;
  blockRegistry?: BlockRegistry;
  report?: ValidationReport;
  appliedFixes?: string[];
}

interface RawExportApiResponse {
  format: ExportFormat;
  filename: string;
  mimeType: string;
  content: string;
  isBinary: boolean;
  blockRegistry: BlockRegistry;
}

export interface DiagramTypesApiResponse {
  types: DiagramTypeMeta[];
  total: number;
}

export interface DesignProfilesApiResponse {
  profiles: DesignProfile[];
  sizeDimensions: Record<string, { width: number; height: number }>;
  detailBudgets: Record<string, { maxNodes: number; showSublabels: boolean; showBadges: boolean }>;
}

function readEnvValue(key: string): string | undefined {
  if (typeof process !== "undefined" && process.env && process.env[key] !== undefined) {
    return process.env[key];
  }
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return metaEnv?.[key];
}

function parseBooleanFlag(raw: string | undefined): boolean {
  if (!raw) return false;
  const normalized = raw.trim().toLowerCase();
  return normalized === "1" || normalized === "true";
}

export function isPythonDiagramsEnabled(overrideEnv?: Record<string, string | undefined>): boolean {
  if (overrideEnv) {
    return (
      parseBooleanFlag(overrideEnv["PYLENS_USE_PYTHON_DIAGRAMS"]) ||
      parseBooleanFlag(overrideEnv["VITE_PYLENS_USE_PYTHON_DIAGRAMS"])
    );
  }
  return (
    parseBooleanFlag(readEnvValue("PYLENS_USE_PYTHON_DIAGRAMS")) ||
    parseBooleanFlag(readEnvValue("VITE_PYLENS_USE_PYTHON_DIAGRAMS"))
  );
}

export function isDualRunParityEnabled(overrideEnv?: Record<string, string | undefined>): boolean {
  if (overrideEnv) {
    return (
      parseBooleanFlag(overrideEnv["PYLENS_DIAGRAM_DUAL_RUN"]) ||
      parseBooleanFlag(overrideEnv["VITE_PYLENS_DIAGRAM_DUAL_RUN"])
    );
  }
  return (
    parseBooleanFlag(readEnvValue("PYLENS_DIAGRAM_DUAL_RUN")) ||
    parseBooleanFlag(readEnvValue("VITE_PYLENS_DIAGRAM_DUAL_RUN"))
  );
}

export function resolvePythonApiBaseUrl(explicitUrl?: string): string {
  const raw =
    explicitUrl ??
    readEnvValue("VITE_PYLENS_API_URL") ??
    readEnvValue("PYLENS_PYTHON_API_URL") ??
    "";
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) {
    throw new PythonApiError(
      "Python diagram backend URL is not configured (set VITE_PYLENS_API_URL or PYLENS_PYTHON_API_URL).",
      "UNCONFIGURED",
    );
  }
  return trimmed;
}

function decodeBase64Bytes(b64: string): Uint8Array {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(b64, "base64"));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
  options: PythonClientOptions = {},
): Promise<T> {
  const baseUrl = resolvePythonApiBaseUrl(options.baseUrl);
  const fetchImpl = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(`${baseUrl}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      let detail = `Python diagram backend returned HTTP ${res.status}`;
      try {
        const errBody = (await res.json()) as { detail?: unknown };
        if (typeof errBody.detail === "string") detail = errBody.detail;
      } catch {
        // ignore JSON parse errors on error bodies
      }
      throw new PythonApiError(detail, "HTTP_ERROR", res.status);
    }

    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof PythonApiError) throw err;
    if (err instanceof Error && err.name === "AbortError") {
      throw new PythonApiError(`Python diagram backend timed out after ${timeoutMs}ms.`, "TIMEOUT");
    }
    throw new PythonApiError(
      `Python diagram backend unavailable: ${err instanceof Error ? err.message : String(err)}`,
      "UNAVAILABLE",
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchPythonHealth(
  options: PythonClientOptions = {},
): Promise<{ ok: boolean; version: string }> {
  return requestJson<{ ok: boolean; version: string }>("/health", { method: "GET" }, options);
}

export async function fetchDiagramTypes(
  params: { category?: DiagramCategory; q?: string } = {},
  options: PythonClientOptions = {},
): Promise<DiagramTypesApiResponse> {
  const qs = new URLSearchParams();
  if (params.category) qs.set("category", params.category);
  if (params.q) qs.set("q", params.q);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return requestJson<DiagramTypesApiResponse>(
    `/api/diagrams/types${suffix}`,
    { method: "GET" },
    options,
  );
}

export async function fetchDesignProfiles(
  options: PythonClientOptions = {},
): Promise<DesignProfilesApiResponse> {
  return requestJson<DesignProfilesApiResponse>(
    "/api/diagrams/profiles",
    { method: "GET" },
    options,
  );
}

export async function generateDiagramViaPython(
  input: { prompt: string; preferredType?: DiagramTypeId; profile?: DesignProfile },
  options: PythonClientOptions = {},
): Promise<GenerateApiResponse> {
  return requestJson<GenerateApiResponse>(
    "/api/diagrams/generate",
    { method: "POST", body: JSON.stringify(input) },
    options,
  );
}

export async function computeLayoutViaPython(
  document: DiagramDocument,
  profile?: DesignProfile,
  options: PythonClientOptions = {},
): Promise<LayoutResult> {
  return requestJson<LayoutResult>(
    "/api/diagrams/layout",
    { method: "POST", body: JSON.stringify({ document, profile }) },
    options,
  );
}

export async function renderDiagramViaPython(
  document: DiagramDocument,
  profile?: DesignProfile,
  options: PythonClientOptions = {},
): Promise<RenderApiResponse> {
  return requestJson<RenderApiResponse>(
    "/api/diagrams/render",
    { method: "POST", body: JSON.stringify({ document, profile }) },
    options,
  );
}

export async function validateDiagramViaPython(
  document: DiagramDocument,
  profile?: DesignProfile,
  options: PythonClientOptions = {},
): Promise<ValidationReport> {
  return requestJson<ValidationReport>(
    "/api/diagrams/validate",
    { method: "POST", body: JSON.stringify({ document, profile }) },
    options,
  );
}

export async function autoFixDiagramViaPython(
  document: DiagramDocument,
  profile?: DesignProfile,
  options: PythonClientOptions = {},
): Promise<RenderApiResponse> {
  return requestJson<RenderApiResponse>(
    "/api/diagrams/autofix",
    { method: "POST", body: JSON.stringify({ document, profile }) },
    options,
  );
}

export async function importDiagramViaPython(
  input: { format: ImportFormat; source: string; title?: string; profile?: DesignProfile },
  options: PythonClientOptions = {},
): Promise<ImportApiResponse> {
  return requestJson<ImportApiResponse>(
    "/api/diagrams/import",
    { method: "POST", body: JSON.stringify(input) },
    options,
  );
}

export async function exportDiagramViaPython(
  document: DiagramDocument,
  profile: DesignProfile | undefined,
  format: ExportFormat,
  options: PythonClientOptions = {},
): Promise<ExportResult> {
  const raw = await requestJson<RawExportApiResponse>(
    "/api/diagrams/export",
    { method: "POST", body: JSON.stringify({ document, profile, format }) },
    options,
  );
  return {
    format: raw.format,
    filename: raw.filename,
    mimeType: raw.mimeType,
    content: raw.isBinary ? decodeBase64Bytes(raw.content) : raw.content,
    blockRegistry: raw.blockRegistry,
  };
}

export type { ImportResult };
