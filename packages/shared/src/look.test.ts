import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, cleanLook, coloursOf, contrast, DEFAULT_LOOK, MIN_TEXT, textContrast, type BaseColours } from "./look.ts";

test("contrast after WCAG", () => {
  assert.equal(Math.round(contrast("#000000", "#ffffff")), 21);
  assert.equal(contrast("#777777", "#ffffff").toFixed(2), "4.48");
});

function check(c: BaseColours, strong = false) {
  const v = coloursOf(c, strong);
  const on = (name: keyof typeof v, min: number) => {
    for (const ground of ["--bg", "--panel"] as const) assert.ok(contrast(v[name], v[ground]) >= min, `${name} on ${ground} of ${JSON.stringify(c)}`);
  };
  on("--text", MIN_TEXT);
  on("--accent", strong ? 7 : MIN_TEXT);
  on("--danger", strong ? 7 : MIN_TEXT);
  on("--focus", 3);
  on("--border", 3);
  on("--left", 3);
  on("--right", 3);
  assert.ok(contrast(v["--accent-text"], v["--accent"]) >= MIN_TEXT, "button");
}

test("every theme whose text is readable is readable as a whole", () => {
  check(BASE.lightContrast, true);
  check(BASE.darkContrast, true);
  const steps = ["00", "55", "aa", "ff"];
  const all = steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => `#${r}${g}${b}`)));
  let checked = 0;
  for (const bg of all)
    for (const text of all)
      if (textContrast({ bg, text, accent: bg }) >= MIN_TEXT)
        for (const accent of [bg, text, "#808080", "#ff0000"]) {
          check({ bg, text, accent });
          checked++;
        }
  assert.ok(checked > 1000);
});

test("only valid settings are kept", () => {
  assert.deepEqual(cleanLook(null), DEFAULT_LOOK);
  const own = { id: "own-1", name: " Nacht ", bg: "#000000", text: "FFFFFF", accent: "#00ff00" };
  const look = cleanLook({ theme: "own-1", fontSize: "huge", spacing: "x", width: 3, language: "fr", role: "admin", themes: [own, { ...own, id: "own-2", bg: "red;}" }, null] });
  assert.deepEqual(look, { theme: "own-1", fontSize: "huge", spacing: "normal", width: "normal", language: "fr", themes: [{ ...own, name: "Nacht", text: "#ffffff" }] });
  assert.equal(cleanLook({ theme: "own-9" }).theme, "auto", "a deleted theme");
});
