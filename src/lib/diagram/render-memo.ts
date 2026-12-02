import { escapeXml } from "./primitives.ts";
import { DEFAULT_PROFILES } from "./tokens.ts";
import type { DesignProfile, DiagramDocument } from "./types.ts";
import { renderAndValidateWithAutoFix } from "./validator.ts";

export type RenderPipelineFn = typeof renderAndValidateWithAutoFix;

function buildGeometryKey(doc: DiagramDocument, profile: DesignProfile): string {
  // Title only affects SVG geometry in the "loop" hub; all other types render title in metadata/header.
  const titleInGeometry = doc.type === "loop" ? doc.title : "";
  return JSON.stringify({
    type: doc.type,
    variant: doc.variant,
    title: titleInGeometry,
    subtitle: doc.subtitle,
    eyebrow: doc.eyebrow,
    callout: doc.callout,
    nodes: doc.nodes,
    zones: doc.zones,
    edges: doc.edges,
    series: doc.series,
    categories: doc.categories,
    packetFields: doc.packetFields,
    matrix: doc.matrix,
    quadrantAxes: doc.quadrantAxes,
    animation: doc.animation,
    profile,
  });
}

function patchSvgTitle(svg: string, title: string): string {
  const safe = escapeXml(title);
  return svg
    .replace(/aria-label="[^"]*"/, `aria-label="${safe}"`)
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${safe}</title>`);
}

/**
 * Memoizes renderAndValidateWithAutoFix by geometry-affecting document fields + profile,
 * avoiding redundant layout and validation passes when only presentation title changes.
 */
export function createDiagramRenderMemo(runner: RenderPipelineFn = renderAndValidateWithAutoFix) {
  let lastKey: string | null = null;
  let lastResult: ReturnType<RenderPipelineFn> | null = null;
  let executionCount = 0;

  return {
    getExecutionCount: () => executionCount,
    render(doc: DiagramDocument, profile: DesignProfile = DEFAULT_PROFILES[0]) {
      const key = buildGeometryKey(doc, profile);
      if (key !== lastKey || !lastResult) {
        lastKey = key;
        lastResult = runner(doc, profile);
        executionCount += 1;
        return lastResult;
      }

      if (lastResult.rendered.blockRegistry.title !== doc.title) {
        return {
          ...lastResult,
          rendered: {
            ...lastResult.rendered,
            svg: patchSvgTitle(lastResult.rendered.svg, doc.title),
            blockRegistry: {
              ...lastResult.rendered.blockRegistry,
              title: doc.title,
            },
          },
        };
      }

      return lastResult;
    },
  };
}
