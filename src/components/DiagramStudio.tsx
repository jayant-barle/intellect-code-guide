import { useEffect, useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  Code2,
  Download,
  FileUp,
  Layers,
  Loader2,
  Palette,
  Play,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Wand2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { generateDiagramFn, importDiagramFn } from "@/lib/diagram/diagram.functions";
import { exportDiagram, renderSvgToPngBlob, type ExportFormat } from "@/lib/diagram/exporter";
import { buildSampleDocument } from "@/lib/diagram/layouts";
import { ALL_DIAGRAM_TYPES, getDiagramType } from "@/lib/diagram/registry";
import { DEFAULT_PROFILES, parseDesignProfile, serializeDesignProfile } from "@/lib/diagram/tokens";
import {
  ANIMATION_MODES,
  DETAIL_PRESETS,
  SIZE_PRESETS,
  diagramDocumentSchema,
  type AnimationMode,
  type DesignProfile,
  type DetailPreset,
  type DiagramDocument,
  type DiagramTypeId,
  type SizePreset,
} from "@/lib/diagram/types";
import { createDiagramRenderMemo } from "@/lib/diagram/render-memo";
import {
  exportDiagramViaPython,
  fetchDesignProfiles,
  generateDiagramViaPython,
  importDiagramViaPython,
  isPythonDiagramsEnabled,
} from "@/lib/diagram/python-api";
import type { ImportFormat } from "@/lib/diagram/importers";
import { cn } from "@/lib/utils";

const SAVED_DIAGRAMS_KEY = "pylens-saved-diagrams-v1";
const SAVED_PROFILES_KEY = "pylens-diagram-profiles-v1";
export const MERMAID_HANDOFF_KEY = "pylens-diagram-mermaid-handoff";

interface SavedDiagram {
  id: string;
  title: string;
  updatedAt: string;
  document: DiagramDocument;
  profileId: string;
}

function triggerDownload(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DiagramStudio() {
  const runGenerate = useMutation({ mutationFn: useServerFn(generateDiagramFn) });
  const runImport = useMutation({ mutationFn: useServerFn(importDiagramFn) });

  const [doc, setDoc] = useState<DiagramDocument>(() => buildSampleDocument("architecture"));
  const [title, setTitle] = useState<string>(() => doc.title);
  const [profiles, setProfiles] = useState<DesignProfile[]>(DEFAULT_PROFILES);
  const [profile, setProfile] = useState<DesignProfile>(DEFAULT_PROFILES[0]);
  const [savedDiagrams, setSavedDiagrams] = useState<SavedDiagram[]>([]);

  const [prompt, setPrompt] = useState("");
  const [autoSelectType, setAutoSelectType] = useState(true);
  const [zoom, setZoom] = useState(100);
  const [pngScale, setPngScale] = useState<number>(2);
  const [rightTab, setRightTab] = useState("preview");

  // Import state
  const [importFormat, setImportFormat] = useState<ImportFormat>("mermaid");
  const [importSource, setImportSource] = useState(
    "flowchart TD\n  A[Client] -->|HTTPS| B[API Gateway]\n  B --> C[Postgres DB]",
  );
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);

  // Raw JSON editor state
  const [jsonDraft, setJsonDraft] = useState(() => JSON.stringify(doc, null, 2));
  const [jsonError, setJsonError] = useState<string | null>(null);

  // Load saved diagrams, profiles, and optional Mermaid handoff on mount
  useEffect(() => {
    try {
      const rawDiagrams = window.localStorage.getItem(SAVED_DIAGRAMS_KEY);
      if (rawDiagrams) setSavedDiagrams(JSON.parse(rawDiagrams));

      const rawProfiles = window.localStorage.getItem(SAVED_PROFILES_KEY);
      if (rawProfiles) {
        const parsed = JSON.parse(rawProfiles) as DesignProfile[];
        if (Array.isArray(parsed) && parsed.length > 0) setProfiles(parsed);
      } else if (isPythonDiagramsEnabled()) {
        fetchDesignProfiles()
          .then((res) => {
            if (Array.isArray(res.profiles) && res.profiles.length > 0) {
              setProfiles(res.profiles);
            }
          })
          .catch(() => {
            // Safe fallback to bundled DEFAULT_PROFILES when backend is unavailable
          });
      }

      const handoff = window.localStorage.getItem(MERMAID_HANDOFF_KEY);
      if (handoff) {
        window.localStorage.removeItem(MERMAID_HANDOFF_KEY);
        setImportFormat("mermaid");
        setImportSource(handoff);
        runImport
          .mutateAsync({ data: { format: "mermaid", source: handoff, profile } })
          .then((res) => {
            if (res.ok && res.document) {
              setDoc(res.document);
              toast.success("Imported flowchart into Diagram Studio");
            }
          })
          .catch(() => {});
      }
    } catch {
      // Ignore storage errors
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setTitle(doc.title);
  }, [doc]);

  useEffect(() => {
    if (rightTab === "edit") {
      setJsonDraft(JSON.stringify({ ...doc, title }, null, 2));
    }
  }, [doc, title, rightTab]);

  // Deterministic render + validation cycle memoized by geometry-affecting fields
  const renderMemo = useMemo(() => createDiagramRenderMemo(), []);
  const { rendered, report, appliedFixes } = useMemo(
    () => renderMemo.render(doc, profile),
    [renderMemo, doc, profile],
  );

  const getEffectiveDoc = (): DiagramDocument => (title === doc.title ? doc : { ...doc, title });

  const commitTitle = () => {
    if (title !== doc.title) {
      setDoc((prev) => ({ ...prev, title }));
    }
  };

  const handleGenerate = async () => {
    if (!prompt.trim()) {
      toast.error("Enter a description of what you want to visualize.");
      return;
    }
    try {
      const payload = {
        prompt: prompt.trim(),
        preferredType: autoSelectType ? undefined : doc.type,
        profile,
      };
      const res = isPythonDiagramsEnabled()
        ? await generateDiagramViaPython(payload)
        : await runGenerate.mutateAsync({ data: payload });
      setDoc(res.document);
      setRightTab("preview");
      toast.success(
        `Generated ${getDiagramType(res.document.type).name} (${res.source === "ai" ? "AI" : "Local Engine"})`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate diagram");
    }
  };

  const handleImport = async () => {
    setImportErrors([]);
    setImportWarnings([]);
    try {
      const payload = {
        format: importFormat,
        source: importSource,
        profile,
      };
      const res = isPythonDiagramsEnabled()
        ? await importDiagramViaPython(payload)
        : await runImport.mutateAsync({ data: payload });
      if (!res.ok) {
        setImportErrors(res.errors ?? []);
        setImportWarnings(res.warnings);
        toast.error("Import failed — see error details");
        return;
      }
      if (!res.document) return;
      setImportWarnings(res.warnings);
      setDoc(res.document);
      setRightTab("preview");
      toast.success(`Imported ${importFormat} diagram into PyLens`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import failed");
    }
  };

  const handleExport = async (format: ExportFormat) => {
    const effectiveDoc = getEffectiveDoc();
    try {
      if (format === "png") {
        const currentRender = renderMemo.render(effectiveDoc, profile).rendered;
        const blob = await renderSvgToPngBlob(
          currentRender.svg,
          currentRender.layout.width,
          currentRender.layout.height,
          pngScale,
        );
        triggerDownload(`${effectiveDoc.type}-${pngScale}x.png`, blob);
        toast.success(`Exported PNG (${pngScale}x)`);
        return;
      }
      const res = isPythonDiagramsEnabled()
        ? await exportDiagramViaPython(effectiveDoc, profile, format)
        : exportDiagram(effectiveDoc, profile, format);
      const blob =
        typeof res.content === "string"
          ? new Blob([res.content], { type: res.mimeType })
          : new Blob([new Uint8Array(res.content)], { type: res.mimeType });
      triggerDownload(res.filename, blob);
      toast.success(`Exported ${format.toUpperCase()}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Export ${format} failed`);
    }
  };

  const handleSaveDiagram = () => {
    const effectiveDoc = getEffectiveDoc();
    const entry: SavedDiagram = {
      id: effectiveDoc.id || `diag-${Date.now()}`,
      title: effectiveDoc.title,
      updatedAt: new Date().toISOString(),
      document: effectiveDoc,
      profileId: profile.id,
    };
    const next = [entry, ...savedDiagrams.filter((d) => d.id !== entry.id)].slice(0, 30);
    setSavedDiagrams(next);
    try {
      window.localStorage.setItem(SAVED_DIAGRAMS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    toast.success("Diagram saved to workspace");
  };

  const handleDeleteSaved = (id: string) => {
    const next = savedDiagrams.filter((d) => d.id !== id);
    setSavedDiagrams(next);
    try {
      window.localStorage.setItem(SAVED_DIAGRAMS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleSaveCustomProfile = () => {
    const custom: DesignProfile = {
      ...profile,
      id: `custom-${Date.now()}`,
      name: `${profile.skin} (${profile.theme}) Custom`,
    };
    const next = [...profiles, custom];
    setProfiles(next);
    setProfile(custom);
    try {
      window.localStorage.setItem(SAVED_PROFILES_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    toast.success("Saved design profile");
  };

  const handleAddNode = () => {
    const idx = doc.nodes.length + 1;
    const newId = `node-${idx}`;
    const lastId = doc.nodes[doc.nodes.length - 1]?.id;
    setDoc({
      ...doc,
      nodes: [
        ...doc.nodes,
        { id: newId, label: `Component ${idx}`, kind: "service", step: Math.min(12, idx) },
      ],
      edges: lastId
        ? [...doc.edges, { from: lastId, to: newId, role: "default", style: "solid" }]
        : doc.edges,
    });
  };

  const handleApplyJson = () => {
    try {
      const parsed = diagramDocumentSchema.parse(JSON.parse(jsonDraft));
      setDoc(parsed);
      setJsonError(null);
      toast.success("Applied semantic JSON");
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : "Invalid JSON schema");
    }
  };

  const activeMeta = getDiagramType(doc.type);

  return (
    <div className="min-h-[calc(100vh-3rem)] bg-background">
      <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 space-y-6">
        {/* Header */}
        <header className="flex flex-col gap-4 border-b border-border pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-neon">
              <span className="size-1.5 rounded-full bg-neon" />
              54-Type Deterministic Diagram Engine
            </div>
            <h1 className="font-mono text-2xl font-semibold tracking-tight text-foreground">
              PyLens Diagram Studio
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Natural-language generation, editorial SVG/HTML rendering, geometry validation,
              4-format import, and multi-format export.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={handleSaveDiagram}
              className="gap-1.5 font-mono text-xs"
            >
              <Save className="size-3.5" /> Save
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleExport("svg")}
              className="gap-1.5 font-mono text-xs"
            >
              <Download className="size-3.5" /> SVG
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleExport("html")}
              className="gap-1.5 font-mono text-xs"
            >
              <Download className="size-3.5" /> HTML
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleExport("png")}
              className="gap-1.5 font-mono text-xs"
            >
              <Download className="size-3.5" /> PNG ({pngScale}x)
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleExport("pdf")}
              className="gap-1.5 font-mono text-xs"
            >
              <Download className="size-3.5" /> PDF
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleExport("json")}
              className="gap-1.5 font-mono text-xs"
            >
              <Code2 className="size-3.5" /> Registry JSON
            </Button>
          </div>
        </header>

        {/* Main Workspace Grid */}
        <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
          {/* Left Controls Column */}
          <aside className="space-y-4">
            {/* NL Prompt Card */}
            <section className="rounded-lg border border-border bg-surface p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-mono text-xs font-semibold text-foreground">
                  <Sparkles className="size-3.5 text-neon" /> AI Diagram Prompt
                </span>
                <label className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSelectType}
                    onChange={(e) => setAutoSelectType(e.target.checked)}
                    className="accent-neon"
                  />
                  Auto-select type
                </label>
              </div>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                rows={3}
                placeholder="e.g. Make me an architecture diagram: web client, API gateway, Redis cache, Postgres..."
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-neon"
              />
              <Button
                onClick={handleGenerate}
                disabled={runGenerate.isPending}
                className="w-full gap-2 bg-neon font-mono text-xs text-background hover:bg-neon/90"
              >
                {runGenerate.isPending ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Wand2 className="size-3.5" />
                )}
                Generate Diagram
              </Button>
              {doc.explanation && (
                <p className="rounded border border-border bg-background/60 px-2.5 py-2 text-[11px] text-muted-foreground">
                  {doc.explanation}
                </p>
              )}
            </section>

            {/* Diagram Type Selector (All 54 Types) */}
            <section className="rounded-lg border border-border bg-surface p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-mono text-xs font-semibold text-foreground">
                  <Layers className="size-3.5 text-neon" /> Diagram Type (54)
                </span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {activeMeta.layoutFamily}
                </Badge>
              </div>
              <Select
                value={doc.type}
                onValueChange={(val) => setDoc(buildSampleDocument(val as DiagramTypeId))}
              >
                <SelectTrigger className="w-full font-mono text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {ALL_DIAGRAM_TYPES.map((t) => (
                    <SelectItem key={t.id} value={t.id} className="font-mono text-xs">
                      {t.name} ({t.id})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">{activeMeta.description}</p>
            </section>

            {/* Design System & Theme Profile */}
            <section className="rounded-lg border border-border bg-surface p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-mono text-xs font-semibold text-foreground">
                  <Palette className="size-3.5 text-neon" /> Design System
                </span>
                <button
                  type="button"
                  onClick={handleSaveCustomProfile}
                  className="font-mono text-[10px] text-neon hover:underline"
                >
                  + Save Profile
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-mono text-[10px] text-muted-foreground">
                    Profile
                  </label>
                  <Select
                    value={profile.id}
                    onValueChange={(id) => {
                      const found = profiles.find((p) => p.id === id);
                      if (found) setProfile(found);
                    }}
                  >
                    <SelectTrigger className="h-8 font-mono text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {profiles.map((p) => (
                        <SelectItem key={p.id} value={p.id} className="font-mono text-xs">
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] text-muted-foreground">
                    Size
                  </label>
                  <Select
                    value={profile.sizePreset}
                    onValueChange={(val) =>
                      setProfile({ ...profile, sizePreset: val as SizePreset })
                    }
                  >
                    <SelectTrigger className="h-8 font-mono text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SIZE_PRESETS.map((s) => (
                        <SelectItem key={s} value={s} className="font-mono text-xs">
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] text-muted-foreground">
                    Detail
                  </label>
                  <Select
                    value={profile.detailPreset}
                    onValueChange={(val) =>
                      setProfile({ ...profile, detailPreset: val as DetailPreset })
                    }
                  >
                    <SelectTrigger className="h-8 font-mono text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DETAIL_PRESETS.map((d) => (
                        <SelectItem key={d} value={d} className="font-mono text-xs">
                          {d}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] text-muted-foreground">
                    Custom Accent
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={profile.customAccent || "#4ade80"}
                      onChange={(e) => setProfile({ ...profile, customAccent: e.target.value })}
                      className="h-8 w-10 cursor-pointer rounded border border-input bg-transparent p-0.5"
                    />
                    <button
                      type="button"
                      onClick={() => setProfile({ ...profile, customAccent: undefined })}
                      className="font-mono text-[10px] text-muted-foreground hover:text-foreground"
                    >
                      Reset
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={profile.dottedPaper}
                    onChange={(e) => setProfile({ ...profile, dottedPaper: e.target.checked })}
                  />
                  Dotted paper
                </label>
                <div className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                  <span>PNG Scale:</span>
                  <select
                    value={pngScale}
                    onChange={(e) => setPngScale(Number(e.target.value))}
                    className="rounded border border-input bg-background px-1.5 py-0.5 text-xs text-foreground"
                  >
                    {[1, 2, 3, 4].map((s) => (
                      <option key={s} value={s}>
                        {s}x
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            {/* Animation Controls */}
            <section className="rounded-lg border border-border bg-surface p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-mono text-xs font-semibold text-foreground">
                  <Play className="size-3.5 text-neon" /> Animation
                </span>
                <Select
                  value={doc.animation.mode}
                  onValueChange={(mode) =>
                    setDoc({ ...doc, animation: { ...doc.animation, mode: mode as AnimationMode } })
                  }
                >
                  <SelectTrigger className="h-7 w-28 font-mono text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ANIMATION_MODES.map((m) => (
                      <SelectItem key={m} value={m} className="font-mono text-xs">
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Static-first &amp; prefers-reduced-motion compliant. HTML export includes
                interactive playback for <code>step</code> &amp; <code>reveal</code>.
              </p>
            </section>
          </aside>

          {/* Right Workspace Column */}
          <main className="space-y-4">
            <Tabs value={rightTab} onValueChange={setRightTab}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <TabsList>
                  <TabsTrigger value="preview" className="font-mono text-xs">
                    Preview
                  </TabsTrigger>
                  <TabsTrigger value="edit" className="font-mono text-xs">
                    Edit &amp; JSON
                  </TabsTrigger>
                  <TabsTrigger value="import" className="font-mono text-xs">
                    Import
                  </TabsTrigger>
                  <TabsTrigger value="validate" className="font-mono text-xs">
                    Validation ({report.score})
                  </TabsTrigger>
                  <TabsTrigger value="saved" className="font-mono text-xs">
                    Saved ({savedDiagrams.length})
                  </TabsTrigger>
                </TabsList>

                <div className="flex items-center gap-1.5">
                  <Button
                    size="icon"
                    variant="outline"
                    className="size-7"
                    onClick={() => setZoom((z) => Math.max(50, z - 15))}
                    aria-label="Zoom out"
                  >
                    <ZoomOut className="size-3.5" />
                  </Button>
                  <span className="w-11 text-center font-mono text-[11px] text-muted-foreground">
                    {zoom}%
                  </span>
                  <Button
                    size="icon"
                    variant="outline"
                    className="size-7"
                    onClick={() => setZoom((z) => Math.min(160, z + 15))}
                    aria-label="Zoom in"
                  >
                    <ZoomIn className="size-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 font-mono text-[11px]"
                    onClick={handleAddNode}
                  >
                    <Plus className="size-3" /> Node
                  </Button>
                </div>
              </div>

              <TabsContent value="preview" className="mt-3">
                <div className="rounded-lg border border-border bg-surface p-4">
                  <div className="mb-3 flex items-center justify-between gap-2 border-b border-border pb-2.5">
                    <input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      onBlur={commitTitle}
                      className="flex-1 bg-transparent font-mono text-sm font-semibold text-foreground focus:outline-none"
                      aria-label="Diagram title"
                    />
                    <Badge
                      variant="outline"
                      className={cn(
                        "font-mono text-[10px]",
                        report.valid
                          ? "border-neon/40 text-neon"
                          : "border-destructive/40 text-destructive",
                      )}
                    >
                      {report.valid ? "VALID" : `${report.errorCount} ERRORS`} · {report.score}/100
                    </Badge>
                  </div>

                  <div className="overflow-auto rounded-md border border-border bg-background/50 p-4">
                    <div
                      style={{ width: `${zoom}%`, minWidth: "100%" }}
                      dangerouslySetInnerHTML={{ __html: rendered.svg }}
                    />
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="edit" className="mt-3">
                <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-foreground">
                      Semantic Model (DiagramDocument JSON)
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setDoc(buildSampleDocument(doc.type))}
                        className="h-7 gap-1 font-mono text-xs"
                      >
                        <RefreshCw className="size-3" /> Reset Sample
                      </Button>
                      <Button
                        size="sm"
                        onClick={handleApplyJson}
                        className="h-7 bg-neon font-mono text-xs text-background hover:bg-neon/90"
                      >
                        Apply JSON
                      </Button>
                    </div>
                  </div>
                  {jsonError && (
                    <p className="rounded border border-destructive/40 bg-destructive/10 px-3 py-2 font-mono text-xs text-destructive">
                      {jsonError}
                    </p>
                  )}
                  <textarea
                    value={jsonDraft}
                    onChange={(e) => setJsonDraft(e.target.value)}
                    rows={18}
                    className="w-full rounded-md border border-input bg-background p-3 font-mono text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-neon"
                  />
                </div>
              </TabsContent>

              <TabsContent value="import" className="mt-3">
                <div className="rounded-lg border border-border bg-surface p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileUp className="size-4 text-neon" />
                      <span className="font-mono text-xs font-semibold text-foreground">
                        Import into PyLens Design System
                      </span>
                    </div>
                    <Select
                      value={importFormat}
                      onValueChange={(v) => setImportFormat(v as ImportFormat)}
                    >
                      <SelectTrigger className="h-8 w-40 font-mono text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="mermaid" className="font-mono text-xs">
                          Mermaid
                        </SelectItem>
                        <SelectItem value="drawio" className="font-mono text-xs">
                          Draw.io (.drawio XML)
                        </SelectItem>
                        <SelectItem value="excalidraw" className="font-mono text-xs">
                          Excalidraw (.json)
                        </SelectItem>
                        <SelectItem value="plantuml" className="font-mono text-xs">
                          PlantUML (.puml)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <textarea
                    value={importSource}
                    onChange={(e) => setImportSource(e.target.value)}
                    rows={12}
                    placeholder="Paste Mermaid, Draw.io XML, Excalidraw JSON, or PlantUML..."
                    className="w-full rounded-md border border-input bg-background p-3 font-mono text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-neon"
                  />

                  {importErrors.length > 0 && (
                    <div className="rounded border border-destructive/40 bg-destructive/10 p-3 font-mono text-xs text-destructive space-y-1">
                      {importErrors.map((e, i) => (
                        <div key={i}>{e}</div>
                      ))}
                    </div>
                  )}
                  {importWarnings.length > 0 && (
                    <div className="rounded border border-warn/40 bg-warn/10 p-3 font-mono text-xs text-warn space-y-1">
                      {importWarnings.map((w, i) => (
                        <div key={i}>{w}</div>
                      ))}
                    </div>
                  )}

                  <Button
                    onClick={handleImport}
                    disabled={runImport.isPending}
                    className="gap-2 bg-neon font-mono text-xs text-background hover:bg-neon/90"
                  >
                    {runImport.isPending ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <FileUp className="size-3.5" />
                    )}
                    Import &amp; Render
                  </Button>
                </div>
              </TabsContent>

              <TabsContent value="validate" className="mt-3">
                <div className="rounded-lg border border-border bg-surface p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {report.valid ? (
                        <CheckCircle2 className="size-4 text-neon" />
                      ) : (
                        <AlertTriangle className="size-4 text-destructive" />
                      )}
                      <span className="font-mono text-xs font-semibold text-foreground">
                        Geometry, Accessibility &amp; SVG Safety Report — {report.score}/100
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {report.errorCount} errors · {report.warningCount} warnings
                    </span>
                  </div>

                  {appliedFixes.length > 0 && (
                    <div className="rounded border border-neon/30 bg-neon/5 p-3 font-mono text-xs text-neon space-y-1">
                      <div className="font-semibold">Auto-Fixes Applied:</div>
                      {appliedFixes.map((fix, i) => (
                        <div key={i}>• {fix}</div>
                      ))}
                    </div>
                  )}

                  {report.findings.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      All geometry, WCAG contrast, accessibility metadata, and SVG safety checks
                      passed.
                    </p>
                  ) : (
                    <div className="divide-y divide-border rounded-md border border-border">
                      {report.findings.map((f) => (
                        <div key={f.id} className="p-3 space-y-1">
                          <div className="flex items-center gap-2 font-mono text-xs">
                            <Badge variant="outline" className="text-[10px]">
                              {f.severity.toUpperCase()}
                            </Badge>
                            <span className="text-foreground font-semibold">{f.category}</span>
                          </div>
                          <p className="text-xs text-foreground/90">{f.message}</p>
                          <p className="text-[11px] text-muted-foreground">Fix: {f.suggestion}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </TabsContent>

              <TabsContent value="saved" className="mt-3">
                <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
                  {savedDiagrams.length === 0 ? (
                    <div className="py-8 text-center text-xs text-muted-foreground">
                      No saved diagrams yet. Click <strong>Save</strong> in the top bar to store the
                      current diagram.
                    </div>
                  ) : (
                    <div className="divide-y divide-border rounded-md border border-border">
                      {savedDiagrams.map((item) => (
                        <div key={item.id} className="flex items-center justify-between gap-3 p-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <Bookmark className="size-3.5 text-neon shrink-0" />
                              <span className="truncate font-mono text-xs font-semibold text-foreground">
                                {item.title}
                              </span>
                              <Badge variant="outline" className="font-mono text-[10px]">
                                {item.document.type}
                              </Badge>
                            </div>
                            <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                              Updated {new Date(item.updatedAt).toLocaleString()}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 font-mono text-xs"
                              onClick={() => {
                                setDoc(item.document);
                                setRightTab("preview");
                                toast.success("Loaded saved diagram");
                              }}
                            >
                              Load
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-7 text-muted-foreground hover:text-destructive"
                              onClick={() => handleDeleteSaved(item.id)}
                              aria-label="Delete saved diagram"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </TabsContent>
            </Tabs>
          </main>
        </div>
      </div>
    </div>
  );
}
