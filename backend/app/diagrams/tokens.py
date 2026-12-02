"""Design tokens, 5 default profiles, and WCAG contrast helpers from src/lib/diagram/tokens.ts."""

from __future__ import annotations

import json
import math
import re
from dataclasses import dataclass

from app.models.diagram import DetailPreset, SizePreset
from app.models.profile import DesignProfile, DesignTokens, TypographyTokens

GEOMETRY_RULES: dict[str, int] = {
    "cornerRadius": 8,
    "tightCornerRadius": 6,
    "minLabelConnectorGap": 6,
    "idealLabelConnectorGap": 8,
    "minAttachPointSpacing": 12,
    "tightAttachPointSpacing": 8,
    "minCornerPortClearance": 8,
    "minNodeGap": 36,
    "defaultNodeWidth": 164,
    "defaultNodeHeight": 62,
    "zonePadding": 24,
    "canvasPadding": 40,
}

SIZE_DIMENSIONS: dict[SizePreset, dict[str, int]] = {
    "compact": {"width": 760, "height": 480},
    "standard": {"width": 1040, "height": 640},
    "wide": {"width": 1280, "height": 740},
    "presentation": {"width": 1440, "height": 840},
}

DETAIL_BUDGETS: dict[DetailPreset, dict[str, int | bool]] = {
    "overview": {"maxNodes": 7, "showSublabels": False, "showBadges": False},
    "balanced": {"maxNodes": 14, "showSublabels": True, "showBadges": True},
    "detailed": {"maxNodes": 32, "showSublabels": True, "showBadges": True},
}

EDITORIAL_LIGHT_TOKENS = DesignTokens(
    paper="#f5f5f5",
    paper2="#ececec",
    ink="#2d3142",
    ink_strong="#111111",
    muted="#4f5d75",
    soft="#5a6580",
    rule="rgba(45,49,66,0.12)",
    rule_solid="#bfc0c0",
    accent="#bf4520",
    accent_tint="rgba(191,69,32,0.08)",
    link="#2e5aa8",
    series=("#7c8f6f", "#5e7a9b", "#b8915a", "#9c6b50", "#6e6479"),
)

EDITORIAL_DARK_TOKENS = DesignTokens(
    paper="#2d3142",
    paper2="#393e53",
    ink="#f5f5f5",
    ink_strong="#111111",
    muted="#bfc0c0",
    soft="#949eb2",
    rule="rgba(245,245,245,0.12)",
    rule_solid="rgba(191,192,192,0.28)",
    accent="#f08a59",
    accent_tint="rgba(240,138,89,0.12)",
    link="#739fdf",
    series=("#9caf8f", "#82a0c0", "#d3ad7a", "#b88670", "#8d8298"),
)

PYLENS_DARK_TOKENS = DesignTokens(
    paper="#17191f",
    paper2="#1f222a",
    ink="#eceef2",
    ink_strong="#0d1310",
    muted="#a0a8b8",
    soft="#8b94a5",
    rule="rgba(236,238,242,0.12)",
    rule_solid="#383d4a",
    accent="#4ade80",
    accent_tint="rgba(74,222,128,0.12)",
    link="#60a5fa",
    series=("#4ade80", "#60a5fa", "#fbbf24", "#f87171", "#c084fc"),
)

PYLENS_LIGHT_TOKENS = DesignTokens(
    paper="#f8faf9",
    paper2="#eef2f0",
    ink="#161b22",
    ink_strong="#0b110d",
    muted="#475569",
    soft="#576574",
    rule="rgba(22,27,34,0.12)",
    rule_solid="#cbd5e1",
    accent="#047857",
    accent_tint="rgba(4,120,87,0.09)",
    link="#2563eb",
    series=("#059669", "#2563eb", "#d97706", "#dc2626", "#7c3aed"),
)

TERMINAL_TOKENS = DesignTokens(
    paper="#141414",
    paper2="#1b1b1b",
    ink="#f5f5f5",
    ink_strong="#111111",
    muted="#9a9a9a",
    soft="#848484",
    rule="rgba(245,245,245,0.12)",
    rule_solid="#2b2b2b",
    accent="#ff5a36",
    accent_tint="rgba(255,90,54,0.12)",
    link="#739fdf",
    series=("#9caf8f", "#82a0c0", "#d3ad7a", "#b88670", "#8d8298"),
)

DEFAULT_TYPOGRAPHY = TypographyTokens(
    title_font='"Inter Tight", ui-sans-serif, system-ui, sans-serif',
    body_font='"Inter Tight", ui-sans-serif, system-ui, sans-serif',
    mono_font='"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
)

DEFAULT_PROFILES: list[DesignProfile] = [
    DesignProfile(
        id="pylens-dark",
        name="PyLens Neon (Dark)",
        skin="pylens",
        theme="dark",
        size_preset="standard",
        detail_preset="balanced",
        dotted_paper=False,
    ),
    DesignProfile(
        id="pylens-light",
        name="PyLens Crisp (Light)",
        skin="pylens",
        theme="light",
        size_preset="standard",
        detail_preset="balanced",
        dotted_paper=False,
    ),
    DesignProfile(
        id="editorial-light",
        name="Editorial Light",
        skin="editorial",
        theme="light",
        size_preset="standard",
        detail_preset="balanced",
        dotted_paper=True,
    ),
    DesignProfile(
        id="editorial-dark",
        name="Editorial Dark",
        skin="editorial",
        theme="dark",
        size_preset="standard",
        detail_preset="balanced",
        dotted_paper=False,
    ),
    DesignProfile(
        id="terminal",
        name="Terminal Mono",
        skin="terminal",
        theme="dark",
        size_preset="standard",
        detail_preset="balanced",
        dotted_paper=False,
    ),
]

_RGBA_RE = re.compile(
    r"rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)",
    re.IGNORECASE,
)
_HEX_RE = re.compile(r"^#([0-9a-f]{3}|[0-9a-f]{6})$", re.IGNORECASE)


def _js_round(value: float) -> int:
    return math.floor(value + 0.5)


@dataclass
class RGBA:
    r: float
    g: float
    b: float
    a: float = 1.0


def parse_color(color: str) -> RGBA:
    c = color.strip()
    if c.startswith("#"):
        hx = c[1:]
        if len(hx) == 3:
            return RGBA(
                r=int(hx[0] + hx[0], 16),
                g=int(hx[1] + hx[1], 16),
                b=int(hx[2] + hx[2], 16),
                a=1.0,
            )
        if len(hx) == 6:
            return RGBA(
                r=int(hx[0:2], 16),
                g=int(hx[2:4], 16),
                b=int(hx[4:6], 16),
                a=1.0,
            )
    match = _RGBA_RE.match(c)
    if match:
        return RGBA(
            r=float(match.group(1)),
            g=float(match.group(2)),
            b=float(match.group(3)),
            a=float(match.group(4)) if match.group(4) is not None else 1.0,
        )
    return RGBA(r=45, g=49, b=66, a=1.0)


def composite_over(fg: RGBA, bg: RGBA) -> RGBA:
    a = fg.a
    return RGBA(
        r=_js_round(fg.r * a + bg.r * (1.0 - a)),
        g=_js_round(fg.g * a + bg.g * (1.0 - a)),
        b=_js_round(fg.b * a + bg.b * (1.0 - a)),
        a=1.0,
    )


def relative_luminance(rgb: RGBA) -> float:
    def _to_linear(v: float) -> float:
        s = v / 255.0
        return s / 12.92 if s <= 0.03928 else ((s + 0.055) / 1.055) ** 2.4

    return 0.2126 * _to_linear(rgb.r) + 0.7152 * _to_linear(rgb.g) + 0.0722 * _to_linear(rgb.b)


def contrast_ratio(fg_color: str, bg_color: str) -> float:
    bg = parse_color(bg_color)
    fg = composite_over(parse_color(fg_color), bg)
    l1 = relative_luminance(fg)
    l2 = relative_luminance(bg)
    lighter = max(l1, l2)
    darker = min(l1, l2)
    return (lighter + 0.05) / (darker + 0.05)


def _rgb_to_hex(r: float, g: float, b: float) -> str:
    def _clamp(n: float) -> int:
        return max(0, min(255, _js_round(n)))

    return f"#{_clamp(r):02x}{_clamp(g):02x}{_clamp(b):02x}"


def ensure_contrast_accent(accent_hex: str, paper_hex: str, is_dark: bool) -> str:
    """Adjusts a custom hex accent color so it clears WCAG 4.5:1 against paper."""
    if not _HEX_RE.match(accent_hex.strip()):
        return accent_hex
    rgb = parse_color(accent_hex)
    for _ in range(24):
        candidate = _rgb_to_hex(rgb.r, rgb.g, rgb.b)
        if contrast_ratio(candidate, paper_hex) >= 4.5:
            return candidate
        if is_dark:
            rgb = RGBA(
                r=rgb.r + (255 - rgb.r) * 0.14,
                g=rgb.g + (255 - rgb.g) * 0.14,
                b=rgb.b + (255 - rgb.b) * 0.14,
                a=1.0,
            )
        else:
            rgb = RGBA(r=rgb.r * 0.86, g=rgb.g * 0.86, b=rgb.b * 0.86, a=1.0)
    return _rgb_to_hex(rgb.r, rgb.g, rgb.b)


def _fmt_channel(value: float) -> str:
    return str(int(value)) if value.is_integer() else f"{value:g}"


def resolve_tokens(profile: DesignProfile) -> DesignTokens:
    if profile.skin == "terminal":
        base = TERMINAL_TOKENS.model_copy(deep=True)
    elif profile.skin == "pylens":
        base = (
            PYLENS_DARK_TOKENS.model_copy(deep=True)
            if profile.theme == "dark"
            else PYLENS_LIGHT_TOKENS.model_copy(deep=True)
        )
    else:
        base = (
            EDITORIAL_DARK_TOKENS.model_copy(deep=True)
            if profile.theme == "dark"
            else EDITORIAL_LIGHT_TOKENS.model_copy(deep=True)
        )

    if profile.custom_accent:
        safe_accent = ensure_contrast_accent(
            profile.custom_accent,
            base.paper,
            profile.theme == "dark",
        )
        rgba = parse_color(safe_accent)
        alpha = 0.14 if profile.theme == "dark" else 0.09
        base.accent = safe_accent
        base.accent_tint = (
            f"rgba({_fmt_channel(rgba.r)},{_fmt_channel(rgba.g)},{_fmt_channel(rgba.b)},{alpha})"
        )

    return base


def get_default_profile(profile_id: str) -> DesignProfile:
    for profile in DEFAULT_PROFILES:
        if profile.id == profile_id:
            return profile
    raise ValueError(f"Unknown default design profile: {profile_id!r}")


def serialize_design_profile(profile: DesignProfile) -> str:
    validated = DesignProfile.model_validate(profile.model_dump(by_alias=True))
    return json.dumps(validated.model_dump(by_alias=True, exclude_none=True), indent=2)


def parse_design_profile(raw: str) -> DesignProfile:
    return DesignProfile.model_validate(json.loads(raw))
