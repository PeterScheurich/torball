#!/usr/bin/env node
/**
 * Waechter gegen Zugangsdaten im Repository.
 *
 * Anlass (2026-12-15): Ein echtes SMTP-Passwort stand seit August in einem Sitzungsprotokoll unter
 * docs/Protokolle/ und kam ueber den oeffentlichen Spiegel auf GitHub. Die Regel „keine Zugangsdaten
 * in getrackte Dateien" stand laengst in CLAUDE.md - aber nichts hat sie geprueft. Dieses Skript ist
 * die Pruefung dazu, nach demselben Muster wie pruefe-barrierefreiheit.mjs.
 *
 *   node scripts/pruefe-geheimnisse.mjs          prueft die fuer den Commit vorgemerkten Dateien
 *                                                (laeuft als pre-commit-Hook, siehe .githooks/)
 *   node scripts/pruefe-geheimnisse.mjs --alle   prueft alle versionierten Dateien (Teil von npm run lint)
 *
 * Gefundene Werte werden nie ausgegeben, nur Datei, Zeile und Art. Eine bewusst erlaubte Zeile
 * (z. B. ein Beispielwert in der Doku, der wie ein Geheimnis aussieht) traegt den Kommentar
 * „geheimnis-pruefung: erlaubt" - mit Begruendung daneben.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const alle = process.argv.includes("--alle");

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

const dateien = (alle ? git("ls-files") : git("diff", "--cached", "--name-only", "--diff-filter=ACMR"))
  .split("\n")
  .filter(Boolean)
  .filter((p) => !/(^|\/)package-lock\.json$|\.(png|ico|jpe?g|gif|webp|woff2?|zip|mp3|wav|webm|pdf)$/i.test(p));

/** Sicher erkennbare Formate - gelten ueberall, auch in Tests. */
const FORMATE = [
  ["Anthropic-API-Key", /sk-ant-[A-Za-z0-9_-]{20,}/],
  ["GitHub-Token", /\b(?:ghp|gho|ghs|ghu)_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}/],
  ["AWS-Schluessel", /\bAKIA[0-9A-Z]{16}\b/],
  ["Privater Schluessel", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["Slack-/GitLab-Token", /\b(?:xox[abps]-|glpat-)[A-Za-z0-9-]{15,}/],
  ["Adresse mit Passwort", /\b[a-z][a-z0-9+.-]*:\/\/[^/\s:@"'`]+:([^/\s@"'`]{4,})@/i],
];

/** Zuweisung an ein Feld, das nach Geheimnis klingt: PASSWORD=..., "apiKey": "...", passwort: "..." */
const ZUWEISUNG =
  /\b\w*(?:password|passwort|passwd|secret|token|api[_-]?key)\w*["']?[ \t]*[=:][ \t]*["'`]?([^\s"'`,;)]{8,})/i;

/** Werte, die offensichtlich keine echten Geheimnisse sind. */
function istPlatzhalter(wert) {
  return (
    /…|\.\.\.|[<>${}()[\]]|process\.env|import\.meta/.test(wert) ||
    /beispiel|example|platzhalter|changeme|geheim|dein|your|xxx|dummy|\btest/i.test(wert) ||
    /^(?:null|undefined|true|false|string|number|boolean)$/i.test(wert) ||
    // Bezeichner und Eigenschaftszugriffe: passwortHash, req.body.passwort, neuesPasswort
    (/^[A-Za-z_][\w.?!]*$/.test(wert) && !/\d/.test(wert)) ||
    // PowerShell-Befehle im Verb-Substantiv-Stil: $passwort = Lese-Passwort
    /^[A-Z][a-z]+-[A-Z][A-Za-z]+$/.test(wert) ||
    // Dateipfade
    /^[./~]|^[A-Za-z]:[\\/]/.test(wert)
  );
}

/** Tests brauchen erfundene Passwoerter - dort gelten nur die sicheren Formate oben. */
const istTestdatei = (p) => /\.test\.[cm]?[jt]sx?$/.test(p);

const funde = [];
for (const datei of dateien) {
  let inhalt;
  try {
    // --alle (Lint vor dem Commit) prueft den Arbeitsstand, der Hook den vorgemerkten Stand.
    inhalt = alle ? readFileSync(datei, "utf8") : git("show", `:${datei}`);
  } catch {
    continue; // geloescht, aber noch versioniert
  }
  if (inhalt.includes("\u0000")) continue; // Binaerdatei
  inhalt.split(/\r?\n/).forEach((zeile, i) => {
    if (/geheimnis-pruefung:\s*erlaubt/.test(zeile)) return;
    for (const [art, rx] of FORMATE) {
      if (rx.test(zeile)) funde.push({ datei, zeile: i + 1, art });
    }
    if (!istTestdatei(datei)) {
      const m = ZUWEISUNG.exec(zeile);
      if (m && !istPlatzhalter(m[1])) funde.push({ datei, zeile: i + 1, art: "Wert fuer ein Passwort-/Schluesselfeld" });
    }
  });
}

if (funde.length === 0) {
  console.log(`Geheimnis-Pruefung: ${dateien.length} Datei(en) geprueft, nichts gefunden.`);
  process.exit(0);
}

console.error("\nGeheimnis-Pruefung: moegliche Zugangsdaten gefunden (Werte werden nicht angezeigt):\n");
for (const f of funde) console.error(`  ${f.datei}:${f.zeile}  ${f.art}`);
console.error(
  "\nEchte Zugangsdaten gehoeren in backend/.env (git-ignoriert) oder in die Systemeinstellungen, nie ins Repository." +
    "\nIst es ein harmloser Beispielwert, die Zeile mit dem Kommentar „geheimnis-pruefung: erlaubt“ markieren und begruenden.\n",
);
process.exit(1);
