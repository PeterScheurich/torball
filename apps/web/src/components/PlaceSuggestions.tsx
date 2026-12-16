import { language } from "../i18n.ts";

const GERMAN_STATES = [
  "Baden-Württemberg", "Bayern", "Berlin", "Brandenburg", "Bremen", "Hamburg", "Hessen", "Mecklenburg-Vorpommern",
  "Niedersachsen", "Nordrhein-Westfalen", "Rheinland-Pfalz", "Saarland", "Sachsen", "Sachsen-Anhalt", "Schleswig-Holstein", "Thüringen",
];
const names = new Intl.DisplayNames([language], { type: "region" });
const COUNTRIES = ["DE", "AT", "CH", "IT", "FR", "BE"].map((code) => names.of(code)!);

/**
 * Suggestions for a state or a country: the usual ones and those already in use. Only suggestions, so a
 * canton or a new country can be typed; but the schedule compares the names, so typing errors matter.
 */
export function PlaceSuggestions({ id, kind, used }: { id: string; kind: "state" | "country"; used: (string | undefined)[] }) {
  const all = new Map<string, string>();
  for (const x of [...(kind === "state" ? GERMAN_STATES : COUNTRIES), ...used]) {
    const name = x?.trim();
    if (name && !all.has(name.toLowerCase())) all.set(name.toLowerCase(), name);
  }
  return (
    <datalist id={id}>
      {[...all.values()].sort((a, b) => a.localeCompare(b)).map((x) => <option key={x} value={x} />)}
    </datalist>
  );
}
