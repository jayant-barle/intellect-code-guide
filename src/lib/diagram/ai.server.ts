import { buildSampleDocument } from "./layouts.ts";
import { ALL_DIAGRAM_TYPES, getDiagramType } from "./registry.ts";
import { DEFAULT_PROFILES } from "./tokens.ts";
import {
  diagramDocumentSchema,
  type DesignProfile,
  type DiagramDocument,
  type DiagramEdge,
  type DiagramNode,
  type DiagramTypeId,
  type NodeKind,
} from "./types.ts";
import { renderAndValidateWithAutoFix } from "./validator.ts";

export interface IntentResult {
  selectedType: DiagramTypeId;
  confidence: number;
  rationale: string;
  recommendOverviewSplit: boolean;
}

export function detectDiagramIntent(prompt: string, preferredType?: DiagramTypeId): IntentResult {
  if (preferredType) {
    const meta = getDiagramType(preferredType);
    return {
      selectedType: preferredType,
      confidence: 1,
      rationale: `Using explicitly selected type "${meta.name}" (${meta.description}).`,
      recommendOverviewSplit: false,
    };
  }

  const lower = prompt.toLowerCase();
  let bestType: DiagramTypeId = "architecture";
  let bestScore = 0;

  for (const meta of ALL_DIAGRAM_TYPES) {
    let score = 0;
    if (lower.includes(meta.id.replace("-", " ")) || lower.includes(meta.name.toLowerCase())) {
      score += 8;
    }
    for (const kw of meta.keywords) {
      if (lower.includes(kw)) score += 2;
    }
    if (score > bestScore) {
      bestScore = score;
      bestType = meta.id;
    }
  }

  // Behavioral trigger boosts
  if (/\b(token|401|handshake|request|response|webhook|oauth)\b/i.test(prompt)) {
    bestType = "sequence";
    bestScore = Math.max(bestScore, 7);
  } else if (/\b(impact|effort|2x2|quadrant|prioritiz)\b/i.test(prompt)) {
    bestType = "quadrant";
    bestScore = Math.max(bestScore, 7);
  } else if (/\b(before|after|migration|delta)\b/i.test(prompt)) {
    bestType = "architecture-delta";
    bestScore = Math.max(bestScore, 7);
  } else if (/\b(bronze|silver|gold|medallion|lakehouse)\b/i.test(prompt)) {
    bestType = "medallion";
    bestScore = Math.max(bestScore, 7);
  } else if (/\b(bit|header|packet|offset|32-bit|tcp|udp)\b/i.test(prompt)) {
    bestType = "packet-structure";
    bestScore = Math.max(bestScore, 7);
  } else if (/\b(table|foreign key|sql|schema|columns)\b/i.test(prompt) && bestScore < 8) {
    bestType = "db-schema";
    bestScore = Math.max(bestScore, 7);
  }

  const tokenCount = prompt.split(/[,;\n]+/).filter((s) => s.trim().length > 2).length;
  const meta = getDiagramType(bestType);

  return {
    selectedType: bestType,
    confidence: Math.min(0.98, 0.5 + bestScore * 0.06),
    rationale: `Selected "${meta.name}" because the prompt aligns with ${meta.whenToUse.toLowerCase()}`,
    recommendOverviewSplit: tokenCount > meta.complexityBudget.maxNodes,
  };
}

function inferNodeKind(label: string): NodeKind {
  const l = label.toLowerCase();
  if (/(postgres|mysql|sqlite|mongo|db|database|warehouse|store)/.test(l)) return "database";
  if (/(redis|cache|memcached)/.test(l)) return "cache";
  if (/(kafka|rabbit|sqs|queue|broker|bus)/.test(l)) return "queue";
  if (/(user|client|browser|mobile|customer|frontend)/.test(l)) return "user";
  if (/(api|gateway|router|proxy|graphql|rest)/.test(l)) return "api";
  if (/(worker|server|backend|auth|engine|service)/.test(l)) return "server";
  if (/(s3|blob|bucket|storage|lake)/.test(l)) return "storage";
  if (/(stripe|github|external|third-party|webhook|cdn)/.test(l)) return "external";
  return "service";
}

/**
 * Deterministic offline semantic generator when AI Gateway is unconfigured.
 */
export function generateDiagramLocally(
  prompt: string,
  preferredType?: DiagramTypeId,
): DiagramDocument {
  const intent = detectDiagramIntent(prompt, preferredType);
  const type = intent.selectedType;
  const base = buildSampleDocument(type);

  // Extract comma/arrow-separated entities from prompt
  const cleaned = prompt
    .replace(/^(make|create|draw|generate|show|give)\s+(me\s+)?(an?|the)?\s*/i, "")
    .replace(/\b(diagram|chart|graph|map|of|for|showing)\b/gi, " ")
    .trim();

  const rawParts = cleaned
    .split(/\s*(?:,|->|-->|→|and|vs)\s*/i)
    .map((p) => p.trim().replace(/[.!?]+$/, ""))
    .filter((p) => p.length >= 2 && p.length <= 42);

  if (rawParts.length >= 2 && base.nodes.length > 0 && type !== "packet-structure") {
    const unique = Array.from(new Set(rawParts)).slice(0, 9);
    const nodes: DiagramNode[] = unique.map((label, idx) => ({
      id: `n${idx + 1}`,
      label: label.charAt(0).toUpperCase() + label.slice(1),
      kind: inferNodeKind(label),
      focal: idx === Math.floor(unique.length / 2),
      step: idx + 1,
    }));

    const edges: DiagramEdge[] = [];
    for (let i = 0; i < nodes.length - 1; i++) {
      edges.push({
        from: nodes[i].id,
        to: nodes[i + 1].id,
        role: i === 0 ? "link" : "default",
        style: "solid",
        step: i + 1,
      });
    }

    return diagramDocumentSchema.parse({
      ...base,
      type,
      title: prompt.length > 56 ? `${prompt.slice(0, 53)}...` : prompt,
      subtitle: `${getDiagramType(type).name} · Deterministic semantic layout`,
      explanation:
        intent.rationale +
        (intent.recommendOverviewSplit ? " Consider splitting into overview + detail." : ""),
      nodes,
      zones: [],
      edges,
    });
  }

  return diagramDocumentSchema.parse({
    ...base,
    title: prompt.length > 56 ? `${prompt.slice(0, 53)}...` : prompt || base.title,
    explanation: intent.rationale,
  });
}

export async function generateDiagramFromPrompt(
  prompt: string,
  options: { preferredType?: DiagramTypeId; profile?: DesignProfile } = {},
) {
  const profile = options.profile ?? DEFAULT_PROFILES[0];
  const intent = detectDiagramIntent(prompt, options.preferredType);
  const apiKey =
    process.env["LOVABLE_API_KEY"] ||
    process.env["OPENAI_API_KEY"] ||
    process.env["GEMINI_API_KEY"];

  let doc: DiagramDocument | null = null;
  let source: "ai" | "local" = "local";

  if (apiKey) {
    try {
      const { generateText, Output } = await import("ai");
      const { createLovableAiGatewayProvider, ANALYSIS_MODEL } =
        await import("../ai-gateway.server.ts");
      const gateway = createLovableAiGatewayProvider(apiKey);
      const meta = getDiagramType(intent.selectedType);

      const { output } = await generateText({
        model: gateway(ANALYSIS_MODEL),
        system:
          "You are a senior software architect creating clean, concise semantic diagram models. " +
          "Keep node count <= 10 for clarity, mark 1-2 focal nodes, and return strict JSON matching the schema.",
        prompt:
          `Create a "${meta.id}" (${meta.name}) diagram for: "${prompt}".\n` +
          `Type guidance: ${meta.description}\n` +
          `Include meaningful labels, semantic node kinds (service, database, api, user, server, external, queue, cache, decision), and an explanation of why this visualization fits.`,
        output: Output.object({ schema: diagramDocumentSchema }),
      });

      doc = diagramDocumentSchema.parse({ ...output, type: intent.selectedType });
      source = "ai";
    } catch (err) {
      console.warn("[Diagram AI] Gateway failed, falling back to deterministic generator:", err);
    }
  }

  if (!doc) {
    doc = generateDiagramLocally(prompt, options.preferredType);
    source = "local";
  }

  const result = renderAndValidateWithAutoFix(doc, profile);
  return {
    document: doc,
    intent,
    source,
    ...result,
  };
}
