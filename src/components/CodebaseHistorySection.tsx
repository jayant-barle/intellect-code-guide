import { AlertTriangle, FileCode2, FolderTree } from "lucide-react";
import type { CodebaseHistoryRecord } from "@/lib/codebase-history.client";
import type { CodebaseIssue, FileNode } from "@/lib/codebase-analyzer-types";
import { Badge } from "@/components/ui/badge";

interface CodebaseHistorySectionProps {
  reports: CodebaseHistoryRecord[];
}

function TreeNode({ node, depth = 0 }: { node: FileNode; depth?: number }) {
  if (node.type === "file") {
    return (
      <li
        className="flex min-w-0 items-center gap-2 py-1 font-mono text-xs text-muted-foreground"
        style={{ paddingLeft: depth * 14 }}
      >
        <FileCode2 className="size-3.5 shrink-0" />
        <span className="truncate">{node.name}</span>
        <span className="ml-auto shrink-0 text-[10px]">{node.lines}L</span>
      </li>
    );
  }

  return (
    <li className="min-w-0">
      <details open={depth === 0}>
        <summary className="flex cursor-pointer list-none items-center gap-2 py-1 font-mono text-xs font-semibold text-foreground">
          <FolderTree className="size-3.5 shrink-0 text-neon" />
          <span className="truncate">{node.name}</span>
          <span className="ml-auto shrink-0 text-[10px] font-normal text-muted-foreground">
            {node.children?.length ?? 0}
          </span>
        </summary>
        {node.children?.length ? (
          <ul className="ml-2 border-l border-border/60">
            {node.children.map((child) => (
              <TreeNode key={child.path} node={child} depth={depth + 1} />
            ))}
          </ul>
        ) : null}
      </details>
    </li>
  );
}

function getIssues(record: CodebaseHistoryRecord): CodebaseIssue[] {
  const { bugs, security, performance, quality } = record.result;
  return [...bugs.issues, ...security.issues, ...performance.issues, ...quality.issues];
}

export function CodebaseHistorySection({ reports }: CodebaseHistorySectionProps) {
  if (!reports.length) return null;

  return (
    <section
      className="space-y-4 border-b border-border pb-6"
      aria-labelledby="codebase-history-heading"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="codebase-history-heading" className="font-mono text-lg font-bold text-foreground">
            Repository analyses
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Saved in this browser; source file contents are not stored in these reports.
          </p>
        </div>
        <Badge variant="outline" className="font-mono text-[10px]">
          {reports.length} report{reports.length === 1 ? "" : "s"}
        </Badge>
      </div>

      <ul className="space-y-3">
        {reports.map((record) => {
          const { result } = record;
          const issues = getIssues(record);
          return (
            <li
              key={record.id}
              className="overflow-hidden rounded-md border border-border bg-surface"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate font-mono text-sm font-semibold text-foreground">
                      {result.projectName}
                    </h3>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {result.ingestMethod === "github"
                        ? "GitHub"
                        : result.ingestMethod === "folder"
                          ? "Folder"
                          : "ZIP"}
                    </Badge>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                    {new Date(record.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-muted-foreground">
                  <span>{result.overview.totalFiles} files</span>
                  <span>{result.overview.totalDirectories} folders</span>
                  <span className="inline-flex items-center gap-1.5">
                    <AlertTriangle className="size-3.5" /> {issues.length} issues
                  </span>
                </div>
              </div>

              <details className="border-t border-border/70">
                <summary className="cursor-pointer px-4 py-2 font-mono text-xs text-neon">
                  View structure and issues
                </summary>
                <div className="grid gap-5 border-t border-border/60 p-4 lg:grid-cols-2">
                  <div className="min-w-0">
                    <h4 className="mb-2 font-mono text-xs font-semibold text-foreground">
                      Project structure
                    </h4>
                    <div className="max-h-80 overflow-auto rounded-md border border-border/70 bg-background/50 p-2">
                      <ul>
                        <TreeNode node={result.fileTree} />
                      </ul>
                    </div>
                  </div>
                  <div className="min-w-0">
                    <h4 className="mb-2 font-mono text-xs font-semibold text-foreground">
                      Detected issues
                    </h4>
                    {issues.length ? (
                      <ul className="max-h-80 space-y-2 overflow-auto">
                        {issues.map((issue) => (
                          <li
                            key={`${issue.id}-${issue.file}`}
                            className="border-l-2 border-border pl-3 py-1"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-foreground">
                                {issue.title}
                              </span>
                              <Badge variant="outline" className="font-mono text-[10px]">
                                {issue.severity}
                              </Badge>
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {issue.file}:{issue.line} · {issue.description}
                            </p>
                            <p className="mt-1 text-xs text-foreground/80">
                              {issue.recommendation}
                            </p>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        No static-analysis issues were detected.
                      </p>
                    )}
                  </div>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
