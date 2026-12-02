"""Deterministic SVG + Standalone HTML renderer ported from src/lib/diagram/renderer.ts."""

from __future__ import annotations

from dataclasses import dataclass

from app.diagrams.animation import (
    build_animation_controls_html,
    build_animation_script,
    build_animation_styles,
)
from app.diagrams.layouts import compute_diagram_layout
from app.diagrams.primitives import (
    escape_xml,
    fmt_num,
    render_defs,
    render_edge_svg,
    render_node_svg,
    render_zone_svg,
)
from app.diagrams.tokens import (
    DEFAULT_PROFILES,
    DEFAULT_TYPOGRAPHY,
    DETAIL_BUDGETS,
    resolve_tokens,
)
from app.models.diagram import BlockRegistry, DiagramDocument, LayoutResult
from app.models.profile import DesignProfile, DesignTokens, TypographyTokens


@dataclass
class RenderedDiagram:
    svg: str
    html: str
    layout: LayoutResult
    block_registry: BlockRegistry
    tokens: DesignTokens
    typography: TypographyTokens


def render_diagram(
    doc: DiagramDocument,
    profile: DesignProfile | None = None,
    typography: TypographyTokens | None = None,
) -> RenderedDiagram:
    """Deterministic SVG + Standalone HTML renderer.

    Paint order: background -> zones -> arrows -> labels -> nodes -> customSvg.
    """
    prof = profile if profile is not None else DEFAULT_PROFILES[0]
    typo = typography if typography is not None else DEFAULT_TYPOGRAPHY
    tokens = resolve_tokens(prof)
    detail = DETAIL_BUDGETS[prof.detail_preset]
    layout = compute_diagram_layout(doc, prof, tokens, typo)
    animated = doc.animation.mode != "none"

    defs = render_defs(tokens, prof.dotted_paper)
    dot_bg = (
        '\n<rect width="100%" height="100%" fill="url(#dd-dots)" opacity="0.65"/>'
        if prof.dotted_paper
        else ""
    )
    bg = f'<rect width="100%" height="100%" fill="{tokens.paper}"/>{dot_bg}'

    zones_markup = "\n".join(render_zone_svg(z, tokens, typo) for z in layout.zones)
    edges_markup = "\n".join(render_edge_svg(e, tokens, typo, animated) for e in layout.edges)
    nodes_markup = "\n".join(
        render_node_svg(
            n,
            tokens,
            typo,
            show_sublabels=bool(detail["showSublabels"]),
            show_badges=bool(detail["showBadges"]),
            animated=animated,
        )
        for n in layout.nodes
    )

    desc_text = doc.subtitle or doc.explanation or f"{doc.type} diagram"
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" '
        f'viewBox="0 0 {fmt_num(layout.width)} {fmt_num(layout.height)}" '
        f'width="100%" height="auto" role="img" aria-label="{escape_xml(doc.title)}">\n'
        f"  <title>{escape_xml(doc.title)}</title>\n"
        f"  <desc>{escape_xml(desc_text)}</desc>\n"
        f"  {defs}\n"
        f"  {bg}\n"
        f'  <g class="dd-zones">{zones_markup}</g>\n'
        f'  <g class="dd-edges">{edges_markup}</g>\n'
        f'  <g class="dd-nodes">{nodes_markup}</g>\n'
        f'  <g class="dd-custom">{layout.custom_svg}</g>\n'
        "</svg>"
    )

    anim_css = build_animation_styles(doc.animation, tokens)
    anim_controls = build_animation_controls_html(doc.animation)
    anim_script = build_animation_script(doc.animation)

    eyebrow_text = doc.eyebrow if doc.eyebrow else doc.type.upper()
    subtitle_html = f'<p class="dd-subtitle">{escape_xml(doc.subtitle)}</p>' if doc.subtitle else ""
    callout_html = (
        f'<figcaption class="dd-callout">{escape_xml(doc.callout)}</figcaption>'
        if doc.callout
        else ""
    )

    html = (
        f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>{escape_xml(doc.title)}</title>
<style>
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0;
    padding: 32px 24px;
    background: {tokens.paper};
    color: {tokens.ink};
    font-family: {typo.body_font};
  }}
  .dd-figure {{
    max-width: {fmt_num(layout.width)}px;
    margin: 0 auto;
  }}
  .dd-eyebrow {{
    font-family: {typo.mono_font};
    font-size: 10px;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: {tokens.accent};
    margin-bottom: 6px;
  }}
  .dd-title {{
    margin: 0;
    font-size: 26px;
    font-weight: 600;
    letter-spacing: -0.02em;
  }}
  .dd-subtitle {{
    margin: 6px 0 18px;
    font-size: 14px;
    color: {tokens.muted};
  }}
  .dd-canvas {{
    border: 1px solid {tokens.rule};
    border-radius: 10px;
    overflow: hidden;
    background: {tokens.paper};
  }}
  .dd-callout {{
    margin-top: 12px;
    font-size: 13px;
    font-style: italic;
    color: {tokens.soft};
  }}
  {anim_css}
</style>
</head>
<body>
  <figure class="dd-figure" data-motion-root="true" """
        f"""data-motion-mode="{doc.animation.mode}" data-frame="static">
    <div class="dd-eyebrow">{escape_xml(eyebrow_text)}</div>
    <h1 class="dd-title">{escape_xml(doc.title)}</h1>
    {subtitle_html}
    <div class="dd-canvas">{svg}</div>
    {callout_html}
    {anim_controls}
  </figure>
  {anim_script}
</body>
</html>"""
    )

    return RenderedDiagram(
        svg=svg,
        html=html,
        layout=layout,
        block_registry=layout.block_registry,
        tokens=tokens,
        typography=typo,
    )
