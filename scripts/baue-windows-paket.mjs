#!/usr/bin/env node
/**
 * Builds the folder the Windows installer is made from (installer/windows/torball-turniere.iss).
 *
 *   node scripts/baue-windows-paket.mjs --node=<path to node.exe> [--winsw=<path to WinSW-x64.exe>]
 *
 * node.exe comes from the official Node.js zip for Windows (x64), WinSW from its GitHub releases
 * (MIT licence). Both are given as files instead of being downloaded here: what goes into the
 * installer is then exactly what the person building it checked. Their SHA-256 is written to
 * paket.json, so a package can be traced back.
 *
 * Result: dist-paket/Torball-Turniere/ with
 *   node/node.exe           the runtime
 *   app/main.js, cli.js     the server and its commands (shared logic bundled in)
 *   app/web/                the web app
 *   app/node_modules/       production dependencies only
 *   dienst/                 WinSW and its configuration (if --winsw was given)
 *   einrichten.ps1          runs after copying (CouchDB, .env, service), see installer/windows/
 *   paket.json              version, commit, checksums
 *
 * Status: the package build is tested; the installer and einrichten.ps1 are a DRAFT that has not run
 * on a real Windows installation yet (see docs/UEBERGABE.md).
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildAppFolder, packageInfo, repo, stop } from "./app-ordner.mjs";

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const nodeExe = arg("node");
const winsw = arg("winsw");
if (!nodeExe || !existsSync(nodeExe)) stop("--node=<Pfad zu node.exe> fehlt oder die Datei gibt es nicht.");
if (winsw && !existsSync(winsw)) stop(`WinSW nicht gefunden: ${winsw}`);

const sha = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const out = join(repo, "dist-paket", "Torball-Turniere");
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "node"), { recursive: true });
cpSync(nodeExe, join(out, "node", "node.exe"));
buildAppFolder(join(out, "app"));

console.log("Dienst und Einrichtung ...");
mkdirSync(join(out, "dienst"), { recursive: true });
if (winsw) cpSync(winsw, join(out, "dienst", "torball-dienst.exe"));
cpSync(join(repo, "installer/windows/torball-dienst.xml"), join(out, "dienst", "torball-dienst.xml"));
cpSync(join(repo, "installer/windows/einrichten.ps1"), join(out, "einrichten.ps1"));

console.log("paket.json ...");
writeFileSync(
  join(out, "paket.json"),
  JSON.stringify(
    {
      ...packageInfo(),
      nodeSha256: sha(nodeExe),
      nodeVersion: execFileSync(nodeExe, ["--version"], { encoding: "utf8" }).trim(),
      ...(winsw ? { winswSha256: sha(winsw) } : {}),
    },
    null,
    2,
  ),
);
console.log(`\nFertig: ${out}`);
if (!winsw) console.log("Ohne --winsw: Das Paket enthält keinen Dienst, die Einrichtung bricht dann mit einem Hinweis ab.");
console.log("Installer daraus bauen (Inno Setup 6): iscc installer\\windows\\torball-turniere.iss");
