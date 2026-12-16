// The look of the app on this screen. It belongs to the account; without one (guests, helpers) the
// device keeps its own. The last known state is read from the storage, so a page starts in the right
// colours, also without a connection.
import { BASE, cleanLook, coloursOf, isDark, type Look } from "@tt/shared";
import type { Me } from "./api.ts";

const DEVICE = "tt-look";

function stored<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

export const storedMe = () => stored<Me>("tt-me");

/** Until an account has settings of its own, it takes over those of the device. */
export const lookOf = (me: Me | null): Look => cleanLook((!me?.helper && me?.look) || stored(DEVICE));
export const keepOnDevice = (look: Look) => localStorage.setItem(DEVICE, JSON.stringify(look));

const prefersDark = window.matchMedia("(prefers-color-scheme: dark)");
const sheet = new CSSStyleSheet();
document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

export function applyLook(look: Look) {
  const own = look.themes.find((t) => t.id === look.theme);
  const strong = look.theme === "lightContrast" || look.theme === "darkContrast";
  const colours = own ? coloursOf(own) : strong ? coloursOf(BASE[look.theme as "lightContrast"], true) : null;
  const html = document.documentElement;
  // Own and high-contrast colours lie on top of light or dark, whichever they are closer to.
  html.dataset.theme = colours ? (isDark(colours["--bg"]) ? "dark" : "light") : look.theme === "auto" ? (prefersDark.matches ? "dark" : "light") : look.theme;
  html.dataset.fontSize = look.fontSize;
  html.dataset.spacing = look.spacing;
  html.dataset.width = look.width;
  // Not for paper: that stays white.
  sheet.replaceSync(colours ? `@media screen { :root[data-theme] { ${Object.entries(colours).map(([k, v]) => `${k}: ${v};`).join(" ")} } }` : "");
}

prefersDark.addEventListener("change", () => applyLook(lookOf(storedMe())));
applyLook(lookOf(storedMe()));
