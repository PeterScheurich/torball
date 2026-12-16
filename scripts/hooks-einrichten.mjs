#!/usr/bin/env node
/**
 * Laeuft als "prepare" bei jedem npm install und haengt die versionierten Git-Hooks aus .githooks/
 * ein (aktuell: Geheimnis-Pruefung vor jedem Commit). Bewusst fehlertolerant: In einem entpackten
 * Paket oder ZIP ohne .git-Ordner und ohne installiertes Git tut es einfach nichts - eine
 * Installation darf daran nie scheitern.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

if (existsSync(".git") && existsSync(".githooks")) {
  try {
    execFileSync("git", ["config", "core.hooksPath", ".githooks"], { stdio: "ignore" });
  } catch {
    // Kein Git vorhanden: nichts zu tun.
  }
}
