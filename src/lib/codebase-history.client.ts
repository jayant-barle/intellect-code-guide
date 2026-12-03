import type { CodebaseAnalysisResult } from "./codebase-analyzer-types";

export type SavedCodebaseResult = Omit<CodebaseAnalysisResult, "files">;

export interface CodebaseHistoryRecord {
  id: string;
  createdAt: string;
  result: SavedCodebaseResult;
}

const DATABASE_NAME = "pylens-codebase-history";
const STORE_NAME = "reports";
let databasePromise: Promise<IDBDatabase> | undefined;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("Browser history storage is unavailable."));
  }
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          database.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("Could not open browser history."));
    });
  }
  return databasePromise;
}

export async function saveCodebaseReport(
  result: CodebaseAnalysisResult,
): Promise<CodebaseHistoryRecord> {
  const compactResult = JSON.parse(
    JSON.stringify(result, (key, value) => (key === "files" ? undefined : value)),
  ) as SavedCodebaseResult;
  const record: CodebaseHistoryRecord = {
    id: result.id,
    createdAt: result.timestamp,
    result: compactResult,
  };
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(record);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error("Could not save this report."));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error("Saving this report was cancelled."));
  });
  return record;
}

export async function listCodebaseReports(): Promise<CodebaseHistoryRecord[]> {
  const database = await openDatabase();
  const records = await new Promise<CodebaseHistoryRecord[]>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve(request.result as CodebaseHistoryRecord[]);
    request.onerror = () => reject(request.error ?? new Error("Could not read browser history."));
  });
  return records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
