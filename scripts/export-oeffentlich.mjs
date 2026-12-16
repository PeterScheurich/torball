#!/usr/bin/env node
/**
 * Copies the COMMITTED state of this repository into a separate folder for the public mirror -
 * and stops if anything in it looks like it must not be public.
 *
 *   node scripts/export-oeffentlich.mjs <target folder>
 *
 * The target must be a git repository of its own (the public mirror's checkout). The script only
 * writes files there; it never commits or pushes. Publishing stays a deliberate step by a person:
 * look at `git -C <target> status` and `git -C <target> diff`, then commit and push yourself.
 *
 * Why a separate repository instead of pushing this one: this repository is private and its history
 * may contain things that were removed later. The mirror only ever receives clean snapshots.
 *
 * Checks (all must pass, otherwise nothing is written):
 * - the secret check of this repository (scripts/pruefe-geheimnisse.mjs --alle);
 * - every exported file: no private network addresses (10.x, 172.16-31.x, 192.168.x), no address
 *   with a password, no internal git server. A line that is fine anyway carries
 *   "geheimnis-pruefung: erlaubt" with a reason, as for the secret check.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Never exported, whatever is committed. */
const LEAVE_OUT = [/^\.claude\//, /^CLAUDE\.md$/, /^docs\/UEBERGABE\.md$/, // working notes
  /(^|\/)\.env(?!\.example$)(\.|$)/];

const PRUEFUNGEN = [
  ["private Netzwerkadresse", /\b(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/],
  ["Adresse mit Passwort", /\b[a-z][a-z0-9+.-]*:\/\/[^/\s:@"'`]+:([^/\s@"'`]{4,})@/i],
  ["interner Git-Server", /\bgitea\b/i],
];
const ERLAUBT = /geheimnis-pruefung: erlaubt/;

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = process.argv[2] ? resolve(process.argv[2]) : null;

function stop(msg) {
  console.error(`\nExport abgebrochen: ${msg}\nIm Zielordner wurde nichts geändert.`);
  process.exit(1);
}

if (!target) stop("Zielordner fehlt. Aufruf: node scripts/export-oeffentlich.mjs <Zielordner>");
if (!existsSync(join(target, ".git"))) stop(`${target} ist kein Git-Repository. Bitte den Spiegel dort zuerst klonen oder mit git init anlegen.`);
const rel = relative(repo, target);
if (rel === "" || (!rel.startsWith("..") && !isAbsolute(rel))) stop("Der Zielordner darf nicht in diesem Repository liegen.");

const git = (...args) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });

if (git("status", "--porcelain").trim()) {
  console.log("Hinweis: Es gibt nicht committete Änderungen. Exportiert wird nur der committete Stand (HEAD).");
}

// 1. The secret check of this repository.
try {
  execFileSync(process.execPath, [join(repo, "scripts/pruefe-geheimnisse.mjs"), "--alle"], { cwd: repo, stdio: "inherit" });
} catch {
  stop("Die Geheimnis-Prüfung hat etwas gefunden (siehe oben).");
}

// 2. Read every committed file and check it, before writing anything.
const files = git("ls-tree", "-r", "--name-only", "HEAD")
  .split("\n")
  .filter(Boolean)
  .filter((p) => !LEAVE_OUT.some((re) => re.test(p)));
const contents = new Map();
const funde = [];
for (const path of files) {
  const buf = execFileSync("git", ["-C", repo, "show", `HEAD:${path}`], { maxBuffer: 256 * 1024 * 1024 });
  contents.set(path, buf);
  if (buf.includes(0)) continue; // binary
  buf
    .toString("utf8")
    .split("\n")
    .forEach((line, i) => {
      if (ERLAUBT.test(line)) return;
      for (const [art, re] of PRUEFUNGEN) if (re.test(line)) funde.push(`  ${path}:${i + 1}  ${art}`);
    });
}
if (funde.length) {
  console.error("\nDiese Stellen dürfen so nicht öffentlich werden (Werte werden nicht angezeigt):\n");
  console.error(funde.join("\n"));
  stop("Bitte die Stellen bereinigen und committen, dann erneut exportieren.");
}

// 3. Write: remove what is no longer exported, then write all files.
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (dir === target && name === ".git") continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(relative(target, p).replaceAll("\\", "/"));
  }
  return out;
}
let removed = 0;
for (const old of walk(target)) {
  if (!contents.has(old)) {
    rmSync(join(target, old));
    removed++;
  }
}
for (const [path, buf] of contents) {
  mkdirSync(dirname(join(target, path)), { recursive: true });
  writeFileSync(join(target, path), buf);
}
const head = git("rev-parse", "--short", "HEAD").trim();
console.log(`\nExport fertig: ${contents.size} Dateien aus Stand ${head} nach ${target} geschrieben, ${removed} entfernt.`);
console.log("Nichts wurde committet oder gepusht. Nächste Schritte, von Hand:");
console.log(`  git -C "${target}" status`);
console.log(`  git -C "${target}" add -A`);
console.log(`  git -C "${target}" commit -m "Stand ${head}"`);
console.log(`  git -C "${target}" push`);
