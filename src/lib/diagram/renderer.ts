import {
  buildAnimationControlsHtml,
  buildAnimationScript,
  buildAnimationStyles,
} from "./animation.ts";
import { computeDiagramLayout } from "./layouts.ts";
import {
  escapeXml,
  renderDefs,
  renderEdgeSvg,
  renderNodeSvg,
  renderZoneSvg,
} from "./primitives.ts";
import { DEFAULT_PROFILES, DEFAULT_TYPOGRAPHY, DETAIL_BUDGETS, resolveTokens } from "./tokens.ts";
import type {
  BlockRegistry,
  DesignProfile,
  DesignTokens,
  DiagramDocument,
  LayoutResult,
  TypographyTokens,
} from "./types.ts";

export interface RenderedDiagram {
  svg: string;
  html: string;
  layout: LayoutResult;
  blockRegistry: BlockRegistry;
  tokens: DesignTokens;
  typography: TypographyTokens;
}

/**
 * Deterministic SVG + Standalone HTML renderer.
 * Paint order: background -> zones -> arrows -> labels -> nodes -> customSvg.
 */
export function renderDiagram(
  doc: DiagramDocument,
  profile: DesignProfile = DEFAULT_PROFILES[0],
  typography: TypographyTokens = DEFAULT_TYPOGRAPHY,
): RenderedDiagram {
  const tokens = resolveTokens(profile);
  const detail = DETAIL_BUDGETS[profile.detailPreset];
  const layout = computeDiagramLayout(doc, profile, tokens, typography);
  const animated = doc.animation.mode !== "none";

  const defs = renderDefs(tokens, profile.dottedPaper);
  const bg = `<rect width="100%" height="100%" fill="${tokens.paper}"/>${
    profile.dottedPaper
      ? `\n<rect width="100%" height="100%" fill="url(#dd-dots)" opacity="0.65"/>`
      : ""
  }`;

  const zonesMarkup = layout.zones.map((z) => renderZoneSvg(z, tokens, typography)).join("\n");
  const edgesMarkup = layout.edges
    .map((e) => renderEdgeSvg(e, tokens, typography, animated))
    .join("\n");
  const nodesMarkup = layout.nodes
    .map((n) =>
      renderNodeSvg(n, tokens, typography, {
        showSublabels: detail.showSublabels,
        showBadges: detail.showBadges,
        animated,
      }),
    )
    .join("\n");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${layout.width} ${layout.height}" width="100%" height="auto" role="img" aria-label="${escapeXml(doc.title)}">
  <title>${escapeXml(doc.title)}</title>
  <desc>${escapeXml(doc.subtitle || doc.explanation || `${doc.type} diagram`)}</desc>
  ${defs}
  ${bg}
  <g class="dd-zones">${zonesMarkup}</g>
  <g class="dd-edges">${edgesMarkup}</g>
  <g class="dd-nodes">${nodesMarkup}</g>
  <g class="dd-custom">${layout.customSvg}</g>
</svg>`;

  const animCss = buildAnimationStyles(doc.animation, tokens);
  const animControls = buildAnimationControlsHtml(doc.animation);
  const animScript = buildAnimationScript(doc.animation);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeXml(doc.title)}</title>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 32px 24px;
    background: ${tokens.paper};
    color: ${tokens.ink};
    font-family: ${typography.bodyFont};
  }
  .dd-figure {
    max-width: ${layout.width}px;
    margin: 0 auto;
  }
  .dd-eyebrow {
    font-family: ${typography.monoFont};
    font-size: 10px;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: ${tokens.accent};
    margin-bottom: 6px;
  }
  .dd-title {
    margin: 0;
    font-size: 26px;
    font-weight: 600;
    letter-spacing: -0.02em;
  }
  .dd-subtitle {
    margin: 6px 0 18px;
    font-size: 14px;
    color: ${tokens.muted};
  }
  .dd-canvas {
    border: 1px solid ${tokens.rule};
    border-radius: 10px;
    overflow: hidden;
    background: ${tokens.paper};
  }
  .dd-callout {
    margin-top: 12px;
    font-size: 13px;
    font-style: italic;
    color: ${tokens.soft};
  }
  ${animCss}
</style>
</head>
<body>
  <figure class="dd-figure" data-motion-root="true" data-motion-mode="${doc.animation.mode}" data-frame="static">
    ${doc.eyebrow ? `<div class="dd-eyebrow">${escapeXml(doc.eyebrow)}</div>` : `<div class="dd-eyebrow">${escapeXml(doc.type.toUpperCase())}</div>`}
    <h1 class="dd-title">${escapeXml(doc.title)}</h1>
    ${doc.subtitle ? `<p class="dd-subtitle">${escapeXml(doc.subtitle)}</p>` : ""}
    <div class="dd-canvas">${svg}</div>
    ${doc.callout ? `<figcaption class="dd-callout">${escapeXml(doc.callout)}</figcaption>` : ""}
    ${animControls}
  </figure>
  ${animScript}
</body>
</html>`;

  return {
    svg,
    html,
    layout,
    blockRegistry: layout.blockRegistry,
    tokens,
    typography,
  };
}
