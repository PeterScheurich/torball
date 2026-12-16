// The app as every installation gets it (Windows and Linux package): server, commands, web app and
// the runtime packages. Used by baue-windows-paket.mjs and baue-linux-paket.mjs.
import { execFileSync, execSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const stop = (msg) => {
  console.error(`Paket nicht gebaut: ${msg}`);
  process.exit(1);
};
// Only fixed arguments from these scripts - npm is a .cmd on Windows and needs a shell.
const run = (cmd, args, cwd = repo) => execSync([cmd, ...args].join(" "), { cwd, stdio: "inherit" });

/** Builds everything and puts it into the folder `app`. */
export function buildAppFolder(app) {
  console.log("App bauen ...");
  run("npm", ["run", "build"]);

  // Every package the server imports at runtime must be a dependency - a forgotten one breaks the
  // installed app at startup, long after this build looked fine.
  const deps = { ...JSON.parse(readFileSync(join(repo, "apps/server/package.json"), "utf8")).dependencies };
  delete deps["@tt/shared"]; // bundled
  mkdirSync(app, { recursive: true });
  for (const file of ["main.js", "cli.js"]) {
    const code = readFileSync(join(repo, "apps/server/dist", file), "utf8");
    const missing = [...code.matchAll(/^import .* from "([^"]+)";$/gm)]
      .map((m) => m[1])
      .filter((s) => !s.startsWith("node:") && !s.startsWith("."))
      .map((s) => s.split("/").slice(0, s.startsWith("@") ? 2 : 1).join("/"))
      .filter((p) => !deps[p]);
    if (missing.includes("@tt/shared")) stop(`${file} lädt @tt/shared zur Laufzeit - es muss mitgebündelt sein (siehe build in apps/server/package.json).`);
    if (missing.length) stop(`${file} braucht Pakete, die nicht in apps/server/package.json stehen: ${[...new Set(missing)].join(", ")}`);
    cpSync(join(repo, "apps/server/dist", file), join(app, file));
  }
  cpSync(join(repo, "apps/web/dist"), join(app, "web"), { recursive: true });

  console.log("Laufzeit-Abhängigkeiten installieren ...");
  writeFileSync(join(app, "package.json"), JSON.stringify({ name: "torball-turniere-app", private: true, type: "module", dependencies: deps }, null, 2));
  run("npm", ["install", "--omit=dev", "--no-audit", "--no-fund", "--ignore-scripts", "--no-package-lock"], app);
}

/** What a package says about itself. */
export const packageInfo = () => ({
  version: JSON.parse(readFileSync(join(repo, "package.json"), "utf8")).version,
  commit: execFileSync("git", ["-C", repo, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim(),
  builtAt: new Date().toISOString(),
});
