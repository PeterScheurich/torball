// The texts of the chosen language. They are loaded before anything else runs, so every file can use
// `t` like a constant; another language means loading the page again.
import { lookOf, storedMe } from "./look.ts";
import { de, type Texts } from "./texts/de.ts";

/** Each language under its own name, so people find theirs whatever is set at the moment. */
export const LANGUAGES = { de: "Deutsch", en: "English", fr: "Français", it: "Italiano" };
export type Language = keyof typeof LANGUAGES;

const known = (l?: string | null): l is Language => !!l && Object.hasOwn(LANGUAGES, l);

/** The choice of the person (see look.ts), else the first known language of the browser, else English. */
export function pick(): Language {
  const stored = lookOf(storedMe()).language;
  if (known(stored)) return stored;
  return navigator.languages.map((l) => l.slice(0, 2).toLowerCase()).find(known) ?? "en";
}

const load: Record<Language, () => Promise<Texts>> = {
  de: async () => de,
  en: () => import("./texts/en.ts").then((m) => m.en),
  fr: () => import("./texts/fr.ts").then((m) => m.fr),
  it: () => import("./texts/it.ts").then((m) => m.it),
};

/** What was wanted; the texts are German if the wanted ones could not be loaded. */
export const chosen = pick();
let current = chosen;
let texts = de;
try {
  texts = await load[current]();
} catch {
  // Never used on this device and no connection: German is always there.
  current = "de";
}
document.documentElement.lang = current;

export const language = current;
export const t = texts;
