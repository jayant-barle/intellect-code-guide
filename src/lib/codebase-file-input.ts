import type { CodebaseFileInput } from "./codebase-analyzer-types";

export const MAX_CODEBASE_FILES = 2000;
export const MAX_CODEBASE_FILE_BYTES = 1024 * 1024;
export const MAX_CODEBASE_TOTAL_BYTES = 5 * 1024 * 1024;

const IGNORED_DIRECTORIES = new Set([
  ".git",
  "node_modules",
  "__pycache__",
  ".venv",
  "venv",
  "env",
  "dist",
  "build",
  ".output",
  ".tanstack",
  ".cache",
  ".vscode",
  ".idea",
  "coverage",
  ".pytest_cache",
  ".turbo",
  ".next",
  ".wrangler",
  "target",
  "bin",
  "obj",
]);

const IGNORED_EXTENSIONS = new Set([
  ".pyc",
  ".pyo",
  ".pyd",
  ".min.js",
  ".min.css",
  ".map",
  ".lock",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".ico",
  ".svg",
  ".mp4",
  ".webm",
  ".zip",
  ".tar",
  ".gz",
  ".woff",
  ".woff2",
  ".ttf",
  ".eot",
  ".exe",
  ".dll",
  ".so",
  ".dylib",
  ".pdf",
  ".wasm",
]);

const TEXT_EXTENSIONS = new Set([
  ".py",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".java",
  ".c",
  ".h",
  ".cpp",
  ".cc",
  ".cxx",
  ".hpp",
  ".go",
  ".rs",
  ".html",
  ".css",
  ".json",
  ".yaml",
  ".yml",
  ".sql",
  ".sh",
  ".md",
  ".rst",
  ".txt",
  ".toml",
  ".ini",
  ".cfg",
  ".xml",
  ".gradle",
  ".properties",
  ".dockerignore",
  ".gitignore",
  ".env.example",
  ".vue",
  ".svelte",
  ".php",
  ".rb",
  ".kt",
  ".swift",
  ".cs",
  ".scala",
  ".ex",
  ".exs",
  ".erl",
  ".hrl",
  ".pl",
]);

const TEXT_FILENAMES =
  /^(readme|license|contributing|dockerfile|makefile|procfile|requirements(?:\..*)?|pyproject\.toml|package\.json|tsconfig(?:\..*)?|vite\.config(?:\..*)?|cargo\.toml|go\.mod|gemfile|rakefile)(?:\.|$)/i;

export function normalizeCodebasePath(input: string): string {
  const path = input.replace(/\\/g, "/").replace(/^\.\//, "");
  if (
    !path ||
    path.startsWith("/") ||
    path.split("/").some((part) => part === ".." || part === "")
  ) {
    throw new Error("This project contains an unsafe file path.");
  }
  return path;
}

export function shouldReadCodebasePath(input: string): boolean {
  let path: string;
  try {
    path = normalizeCodebasePath(input);
  } catch {
    return false;
  }
  const parts = path.split("/");
  if (parts.some((part) => IGNORED_DIRECTORIES.has(part) || part.startsWith(".env"))) return false;
  const filename = parts[parts.length - 1] ?? "";
  if (filename.endsWith(".key") || filename.endsWith(".pem")) return false;
  const extension = filename.includes(".")
    ? filename.slice(filename.lastIndexOf(".")).toLowerCase()
    : "";
  if (IGNORED_EXTENSIONS.has(extension)) return false;
  return TEXT_EXTENSIONS.has(extension) || TEXT_FILENAMES.test(filename);
}

function removeCommonRoot(files: CodebaseFileInput[]): CodebaseFileInput[] {
  if (files.length === 0) return files;
  const firstSegments = files.map((file) => file.path.split("/")[0]);
  const root = firstSegments[0];
  if (
    !root ||
    !files.every((file) => file.path.includes("/") && file.path.split("/")[0] === root)
  ) {
    return files;
  }
  return files.map((file) => ({ ...file, path: file.path.slice(root.length + 1) }));
}

export async function readDirectoryFiles(fileList: FileList | File[]): Promise<{
  projectName: string;
  files: CodebaseFileInput[];
}> {
  const selectedFiles = Array.from(fileList);
  const projectName = selectedFiles[0]?.webkitRelativePath.split("/")[0] || "Uploaded project";
  const candidates = selectedFiles.filter((file) =>
    shouldReadCodebasePath(file.webkitRelativePath || file.name),
  );
  if (candidates.length > MAX_CODEBASE_FILES) {
    throw new Error(`Select a project with no more than ${MAX_CODEBASE_FILES} text files.`);
  }

  let totalBytes = 0;
  const entries: CodebaseFileInput[] = [];
  for (const file of candidates) {
    if (file.size > MAX_CODEBASE_FILE_BYTES) continue;
    totalBytes += file.size;
    if (totalBytes > MAX_CODEBASE_TOTAL_BYTES) {
      throw new Error("The selected source files exceed the 5 MB analysis limit.");
    }
    const rawPath = file.webkitRelativePath || file.name;
    entries.push({
      path: normalizeCodebasePath(rawPath),
      content: await file.text(),
      size: file.size,
    });
  }

  const files = removeCommonRoot(entries);
  if (!files.length) throw new Error("No supported text files were found in this project folder.");
  return { projectName, files };
}

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const input = new Blob([bytes as unknown as BlobPart]).stream();
  const stream = input.pipeThrough(new DecompressionStream("deflate-raw" as CompressionFormat));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function readZipFile(file: File): Promise<{
  projectName: string;
  files: CodebaseFileInput[];
}> {
  if (file.size > MAX_CODEBASE_TOTAL_BYTES) {
    throw new Error("ZIP uploads are limited to 5 MB.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const searchStart = Math.max(0, bytes.length - 65_557);
  let endOffset = -1;
  for (let offset = bytes.length - 22; offset >= searchStart; offset--) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      endOffset = offset;
      break;
    }
  }
  if (endOffset < 0) throw new Error("This ZIP archive is invalid or uses an unsupported format.");

  const entryCount = view.getUint16(endOffset + 10, true);
  const centralOffset = view.getUint32(endOffset + 16, true);
  if (entryCount > MAX_CODEBASE_FILES)
    throw new Error(`ZIP uploads may contain at most ${MAX_CODEBASE_FILES} files.`);

  const decoder = new TextDecoder("utf-8", { fatal: false });
  const entries: CodebaseFileInput[] = [];
  let totalBytes = 0;
  let cursor = centralOffset;

  for (let index = 0; index < entryCount; index++) {
    if (view.getUint32(cursor, true) !== 0x02014b50)
      throw new Error("This ZIP archive is damaged.");
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const externalAttributes = view.getUint32(cursor + 38, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const entryName = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    cursor += 46 + nameLength + extraLength + commentLength;

    if (entryName.endsWith("/")) continue;
    const normalizedPath = normalizeCodebasePath(entryName);
    const unixMode = externalAttributes >>> 16;
    if ((unixMode & 0xf000) === 0xa000)
      throw new Error("ZIP archives containing symbolic links are not supported.");
    if (!shouldReadCodebasePath(normalizedPath) || uncompressedSize > MAX_CODEBASE_FILE_BYTES)
      continue;
    if ((flags & 1) !== 0) throw new Error("Password-protected ZIP archives are not supported.");
    if (uncompressedSize > MAX_CODEBASE_TOTAL_BYTES)
      throw new Error("ZIP expands beyond the 5 MB analysis limit.");
    totalBytes += uncompressedSize;
    if (totalBytes > MAX_CODEBASE_TOTAL_BYTES)
      throw new Error("ZIP expands beyond the 5 MB analysis limit.");
    if (uncompressedSize === 0) {
      entries.push({ path: normalizedPath, content: "", size: 0 });
      continue;
    }

    if (view.getUint32(localOffset, true) !== 0x04034b50)
      throw new Error("This ZIP archive is damaged.");
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = bytes.subarray(dataStart, dataStart + compressedSize);
    const contentBytes =
      method === 0 ? compressed : method === 8 ? await inflateRaw(compressed) : null;
    if (!contentBytes) throw new Error("This ZIP archive uses an unsupported compression method.");
    if (contentBytes.byteLength !== uncompressedSize)
      throw new Error("This ZIP archive failed its size check.");
    entries.push({
      path: normalizedPath,
      content: decoder.decode(contentBytes),
      size: uncompressedSize,
    });
  }

  const files = removeCommonRoot(entries);
  if (!files.length) throw new Error("No supported text files were found in this ZIP archive.");
  return { projectName: file.name.replace(/\.zip$/i, "") || "Uploaded project", files };
}
