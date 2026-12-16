#!/usr/bin/env node
/**
 * Builds the package for an own Linux server: dist-paket/torball-turniere-linux.tar.gz with the app,
 * einrichten.sh (a machine of its own) and einrichten-docker.sh (next to other things). The server then needs neither
 * the source code nor a build.
 *
 *   node scripts/baue-linux-paket.mjs
 */
import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildAppFolder, packageInfo, repo, stop } from "./app-ordner.mjs";

const parent = join(repo, "dist-paket");
const out = join(parent, "torball-turniere-linux");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
buildAppFolder(join(out, "app"));

// Built on any system, it must run on Linux: no package may bring compiled code.
const native = readdirSync(join(out, "app", "node_modules"), { recursive: true }).filter((f) => String(f).endsWith(".node"));
if (native.length) stop(`Diese Dateien laufen nur auf einem bestimmten System: ${native.join(", ")}`);

for (const script of ["einrichten.sh", "einrichten-docker.sh"]) cpSync(join(repo, "installer/linux", script), join(out, script));
cpSync(join(repo, "docker"), join(out, "docker"), { recursive: true });
writeFileSync(join(out, "paket.json"), JSON.stringify(packageInfo(), null, 2));
// Owner root: the id of a Windows user does not exist in a container, and unpacking fails there.
const asRoot = execSync("tar --version").includes("GNU") ? "--owner=0 --group=0 --numeric-owner" : "--uid 0 --gid 0";
execSync(`tar ${asRoot} -czf torball-turniere-linux.tar.gz torball-turniere-linux`, { cwd: parent, stdio: "inherit" });
if (!existsSync(join(parent, "torball-turniere-linux.tar.gz"))) stop("tar hat keine Datei geschrieben.");
console.log(`\nFertig: ${join(parent, "torball-turniere-linux.tar.gz")}\nWeiter wie in docs/betrieb.md beschrieben.`);
