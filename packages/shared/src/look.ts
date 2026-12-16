// How the app looks for one person: colours, type size, spacing, width, language. Stored with the
// account. An own theme is three base colours; everything else is worked out from them so that it
// stays readable.

export const THEMES = ["auto", "light", "dark", "lightContrast", "darkContrast"] as const;
export const FONT_SIZES = ["small", "normal", "large", "huge"] as const;
export const SPACINGS = ["tight", "normal", "wide"] as const;
export const WIDTHS = ["narrow", "normal", "wide", "full"] as const;
export const MAX_OWN_THEMES = 10;

export interface BaseColours {
  bg: string;
  text: string;
  accent: string;
}
export interface OwnTheme extends BaseColours {
  id: string;
  name: string;
}
export interface Look {
  /** One of THEMES, or the id of an own theme. */
  theme: string;
  fontSize: (typeof FONT_SIZES)[number];
  spacing: (typeof SPACINGS)[number];
  width: (typeof WIDTHS)[number];
  /** Missing: the language of the browser. */
  language?: string;
  themes: OwnTheme[];
}
export const DEFAULT_LOOK: Look = { theme: "auto", fontSize: "normal", spacing: "normal", width: "normal", themes: [] };

const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);

/** "#rrggbb" in small letters, or null. */
export function colour(v: unknown): string | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(v ?? "").trim());
  return m ? `#${m[1]!.toLowerCase()}` : null;
}

/** A complete, valid look from anything that claims to be one. */
export function cleanLook(raw: unknown): Look {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const themes: OwnTheme[] = [];
  for (const x of Array.isArray(r.themes) ? r.themes.slice(0, MAX_OWN_THEMES) : []) {
    const t = (x ?? {}) as Record<string, unknown>;
    const [bg, text, accent] = [colour(t.bg), colour(t.text), colour(t.accent)];
    const name = String(t.name ?? "").trim().slice(0, 60);
    const id = String(t.id ?? "");
    if (bg && text && accent && name && /^own-[\w-]{1,40}$/.test(id)) themes.push({ id, name, bg, text, accent });
  }
  return {
    theme: oneOf([...THEMES, ...themes.map((t) => t.id)], r.theme, "auto"),
    fontSize: oneOf(FONT_SIZES, r.fontSize, "normal"),
    spacing: oneOf(SPACINGS, r.spacing, "normal"),
    width: oneOf(WIDTHS, r.width, "normal"),
    ...(/^[a-z]{2}$/.test(String(r.language ?? "")) ? { language: String(r.language) } : {}),
    themes,
  };
}

// ---------- colours ----------

const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a: string, b: string, share: number) => {
  const to = rgb(b);
  return `#${rgb(a).map((x, i) => Math.round(x * (1 - share) + to[i]! * share).toString(16).padStart(2, "0")).join("")}`;
};
function luminance(c: string) {
  const [r, g, b] = rgb(c).map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** Contrast after WCAG, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light! + 0.05) / (dark! + 0.05);
}

/** White text stands out more on it than black. */
export const isDark = (bg: string) => contrast(bg, "#ffffff") >= contrast(bg, "#000000");

/** Required of text (WCAG AA). Below that a theme cannot be saved: the way back would be unreadable. */
export const MIN_TEXT = 4.5;

const panelOf = (bg: string, text: string) => mix(bg, text, 0.05);
/** The lower contrast of the text on the page and on a panel. */
export const textContrast = (c: BaseColours) => Math.min(contrast(c.text, c.bg), contrast(c.text, panelOf(c.bg, c.text)));

/** All colours of the stylesheet. `strong`: for the two high-contrast themes. */
export function coloursOf({ bg, text, accent }: BaseColours, strong = false) {
  const panel = panelOf(bg, text);
  const dark = isDark(bg);
  /** Moves a colour towards the text until it reaches the contrast on the page and on a panel. */
  const reach = (from: string, min: number, start = 0) => {
    for (let i = Math.round(start * 50); i <= 50; i++) {
      const c = mix(from, text, i / 50);
      if (Math.min(contrast(c, bg), contrast(c, panel)) >= min) return c;
    }
    return text;
  };
  const words = strong ? 7 : MIN_TEXT;
  const face = reach(accent, words);
  return {
    "--bg": bg,
    "--panel": panel,
    "--text": text,
    "--line": strong ? reach(bg, 3) : mix(bg, text, 0.18),
    "--accent": face,
    "--accent-text": isDark(face) ? "#ffffff" : "#000000",
    "--danger": reach(dark ? "#f28b9d" : "#a1233b", words),
    "--focus": reach(dark ? "#7fb2ff" : "#0b5fff", MIN_TEXT),
    "--border": reach(bg, strong ? 7 : 3, 0.3),
    "--left": reach(dark ? "#7fb2ff" : "#0b5fff", MIN_TEXT),
    "--right": reach(dark ? "#c9a2ff" : "#8a3ffc", MIN_TEXT),
  };
}

/** Base colours of the fixed themes: the starting points for an own one. */
export const BASE: Record<Exclude<(typeof THEMES)[number], "auto">, BaseColours> = {
  light: { bg: "#ffffff", text: "#1f2028", accent: "#2a7330" },
  dark: { bg: "#16171d", text: "#e5e4e7", accent: "#66bb6a" },
  lightContrast: { bg: "#ffffff", text: "#000000", accent: "#0b4a10" },
  darkContrast: { bg: "#000000", text: "#ffffff", accent: "#8fe694" },
};
