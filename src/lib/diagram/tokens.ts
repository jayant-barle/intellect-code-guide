import {
  designProfileSchema,
  type DesignProfile,
  type DesignTokens,
  type DetailPreset,
  type SizePreset,
  type TypographyTokens,
} from "./types.ts";

export const GEOMETRY_RULES = {
  cornerRadius: 8,
  tightCornerRadius: 6,
  minLabelConnectorGap: 6,
  idealLabelConnectorGap: 8,
  minAttachPointSpacing: 12,
  tightAttachPointSpacing: 8,
  minCornerPortClearance: 8,
  minNodeGap: 36,
  defaultNodeWidth: 164,
  defaultNodeHeight: 62,
  zonePadding: 24,
  canvasPadding: 40,
} as const;

export const SIZE_DIMENSIONS: Record<SizePreset, { width: number; height: number }> = {
  compact: { width: 760, height: 480 },
  standard: { width: 1040, height: 640 },
  wide: { width: 1280, height: 740 },
  presentation: { width: 1440, height: 840 },
};

export const DETAIL_BUDGETS: Record<
  DetailPreset,
  { maxNodes: number; showSublabels: boolean; showBadges: boolean }
> = {
  overview: { maxNodes: 7, showSublabels: false, showBadges: false },
  balanced: { maxNodes: 14, showSublabels: true, showBadges: true },
  detailed: { maxNodes: 32, showSublabels: true, showBadges: true },
};

export const EDITORIAL_LIGHT_TOKENS: DesignTokens = {
  paper: "#f5f5f5",
  paper2: "#ececec",
  ink: "#2d3142",
  inkStrong: "#111111",
  muted: "#4f5d75",
  soft: "#5a6580",
  rule: "rgba(45,49,66,0.12)",
  ruleSolid: "#bfc0c0",
  accent: "#bf4520",
  accentTint: "rgba(191,69,32,0.08)",
  link: "#2e5aa8",
  series: ["#7c8f6f", "#5e7a9b", "#b8915a", "#9c6b50", "#6e6479"],
};

export const EDITORIAL_DARK_TOKENS: DesignTokens = {
  paper: "#2d3142",
  paper2: "#393e53",
  ink: "#f5f5f5",
  inkStrong: "#111111",
  muted: "#bfc0c0",
  soft: "#949eb2",
  rule: "rgba(245,245,245,0.12)",
  ruleSolid: "rgba(191,192,192,0.28)",
  accent: "#f08a59",
  accentTint: "rgba(240,138,89,0.12)",
  link: "#739fdf",
  series: ["#9caf8f", "#82a0c0", "#d3ad7a", "#b88670", "#8d8298"],
};

export const PYLENS_DARK_TOKENS: DesignTokens = {
  paper: "#17191f",
  paper2: "#1f222a",
  ink: "#eceef2",
  inkStrong: "#0d1310",
  muted: "#a0a8b8",
  soft: "#8b94a5",
  rule: "rgba(236,238,242,0.12)",
  ruleSolid: "#383d4a",
  accent: "#4ade80",
  accentTint: "rgba(74,222,128,0.12)",
  link: "#60a5fa",
  series: ["#4ade80", "#60a5fa", "#fbbf24", "#f87171", "#c084fc"],
};

export const PYLENS_LIGHT_TOKENS: DesignTokens = {
  paper: "#f8faf9",
  paper2: "#eef2f0",
  ink: "#161b22",
  inkStrong: "#0b110d",
  muted: "#475569",
  soft: "#576574",
  rule: "rgba(22,27,34,0.12)",
  ruleSolid: "#cbd5e1",
  accent: "#047857",
  accentTint: "rgba(4,120,87,0.09)",
  link: "#2563eb",
  series: ["#059669", "#2563eb", "#d97706", "#dc2626", "#7c3aed"],
};

export const TERMINAL_TOKENS: DesignTokens = {
  paper: "#141414",
  paper2: "#1b1b1b",
  ink: "#f5f5f5",
  inkStrong: "#111111",
  muted: "#9a9a9a",
  soft: "#848484",
  rule: "rgba(245,245,245,0.12)",
  ruleSolid: "#2b2b2b",
  accent: "#ff5a36",
  accentTint: "rgba(255,90,54,0.12)",
  link: "#739fdf",
  series: ["#9caf8f", "#82a0c0", "#d3ad7a", "#b88670", "#8d8298"],
};

export const DEFAULT_TYPOGRAPHY: TypographyTokens = {
  titleFont: '"Inter Tight", ui-sans-serif, system-ui, sans-serif',
  bodyFont: '"Inter Tight", ui-sans-serif, system-ui, sans-serif',
  monoFont: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
};

export const DEFAULT_PROFILES: DesignProfile[] = [
  {
    id: "pylens-dark",
    name: "PyLens Neon (Dark)",
    skin: "pylens",
    theme: "dark",
    sizePreset: "standard",
    detailPreset: "balanced",
    dottedPaper: false,
  },
  {
    id: "pylens-light",
    name: "PyLens Crisp (Light)",
    skin: "pylens",
    theme: "light",
    sizePreset: "standard",
    detailPreset: "balanced",
    dottedPaper: false,
  },
  {
    id: "editorial-light",
    name: "Editorial Light",
    skin: "editorial",
    theme: "light",
    sizePreset: "standard",
    detailPreset: "balanced",
    dottedPaper: true,
  },
  {
    id: "editorial-dark",
    name: "Editorial Dark",
    skin: "editorial",
    theme: "dark",
    sizePreset: "standard",
    detailPreset: "balanced",
    dottedPaper: false,
  },
  {
    id: "terminal",
    name: "Terminal Mono",
    skin: "terminal",
    theme: "dark",
    sizePreset: "standard",
    detailPreset: "balanced",
    dottedPaper: false,
  },
];

export interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function parseColor(color: string): RGBA {
  const c = color.trim();
  if (c.startsWith("#")) {
    const hex = c.slice(1);
    if (hex.length === 3) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
        a: 1,
      };
    }
    if (hex.length === 6) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: 1,
      };
    }
  }
  const rgbaMatch = c.match(
    /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i,
  );
  if (rgbaMatch) {
    return {
      r: Number(rgbaMatch[1]),
      g: Number(rgbaMatch[2]),
      b: Number(rgbaMatch[3]),
      a: rgbaMatch[4] !== undefined ? Number(rgbaMatch[4]) : 1,
    };
  }
  return { r: 45, g: 49, b: 66, a: 1 };
}

export function compositeOver(fg: RGBA, bg: RGBA): RGBA {
  const a = fg.a;
  return {
    r: Math.round(fg.r * a + bg.r * (1 - a)),
    g: Math.round(fg.g * a + bg.g * (1 - a)),
    b: Math.round(fg.b * a + bg.b * (1 - a)),
    a: 1,
  };
}

export function relativeLuminance(rgb: RGBA): number {
  const toLinear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

export function contrastRatio(fgColor: string, bgColor: string): number {
  const bg = parseColor(bgColor);
  const fg = compositeOver(parseColor(fgColor), bg);
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return "#" + [clamp(r), clamp(g), clamp(b)].map((n) => n.toString(16).padStart(2, "0")).join("");
}

/**
 * Adjusts a custom hex accent color so it clears WCAG 4.5:1 against paper.
 */
export function ensureContrastAccent(accentHex: string, paperHex: string, isDark: boolean): string {
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(accentHex.trim())) {
    return accentHex;
  }
  let rgb = parseColor(accentHex);
  for (let i = 0; i < 24; i++) {
    const candidate = rgbToHex(rgb.r, rgb.g, rgb.b);
    if (contrastRatio(candidate, paperHex) >= 4.5) return candidate;
    if (isDark) {
      rgb = {
        r: rgb.r + (255 - rgb.r) * 0.14,
        g: rgb.g + (255 - rgb.g) * 0.14,
        b: rgb.b + (255 - rgb.b) * 0.14,
        a: 1,
      };
    } else {
      rgb = { r: rgb.r * 0.86, g: rgb.g * 0.86, b: rgb.b * 0.86, a: 1 };
    }
  }
  return rgbToHex(rgb.r, rgb.g, rgb.b);
}

export function resolveTokens(profile: DesignProfile): DesignTokens {
  let base: DesignTokens;
  if (profile.skin === "terminal") {
    base = { ...TERMINAL_TOKENS, series: [...TERMINAL_TOKENS.series] as DesignTokens["series"] };
  } else if (profile.skin === "pylens") {
    base =
      profile.theme === "dark"
        ? {
            ...PYLENS_DARK_TOKENS,
            series: [...PYLENS_DARK_TOKENS.series] as DesignTokens["series"],
          }
        : {
            ...PYLENS_LIGHT_TOKENS,
            series: [...PYLENS_LIGHT_TOKENS.series] as DesignTokens["series"],
          };
  } else {
    base =
      profile.theme === "dark"
        ? {
            ...EDITORIAL_DARK_TOKENS,
            series: [...EDITORIAL_DARK_TOKENS.series] as DesignTokens["series"],
          }
        : {
            ...EDITORIAL_LIGHT_TOKENS,
            series: [...EDITORIAL_LIGHT_TOKENS.series] as DesignTokens["series"],
          };
  }

  if (profile.customAccent) {
    const safeAccent = ensureContrastAccent(
      profile.customAccent,
      base.paper,
      profile.theme === "dark",
    );
    const rgba = parseColor(safeAccent);
    base.accent = safeAccent;
    base.accentTint = `rgba(${rgba.r},${rgba.g},${rgba.b},${profile.theme === "dark" ? 0.14 : 0.09})`;
  }

  return base;
}

export function serializeDesignProfile(profile: DesignProfile): string {
  return JSON.stringify(designProfileSchema.parse(profile), null, 2);
}

export function parseDesignProfile(raw: string): DesignProfile {
  return designProfileSchema.parse(JSON.parse(raw));
}
