// Commands for whoever runs the server: backup, putting a backup back, emergency access.
// They work without the app, directly on the database: node --env-file=.env cli.js <command>
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { backupFileName, checkBackup, restoreBackup, writeBackup } from "./backup.ts";
import { readConfig } from "./config.ts";
import { connectCouch } from "./couch.ts";
import { emergencyAccess } from "./emergency.ts";
import { createStore } from "./store.ts";

const HELP = `Befehle:

  sicherung [--ordner=PFAD]
      Schreibt alle Konten, Einstellungen und Turniere in eine Datei.
      Die Datei enthält Zugangsdaten. Bewahre sie so sicher auf wie ein Passwort.

  einspielen --datei=PFAD [--ersetzen] [--als-kopie]
      Stellt den Stand aus einer Sicherung wieder her. Die App darf dabei nicht laufen.
      Gibt es schon Daten, ist --ersetzen nötig. Der bisherige Stand wird vorher gesichert.
      --als-kopie: für eine Sicherung aus einer anderen Installation. Die Einstellungen hier bleiben
      (Adresse, E-Mail-Versand, Impressum). Konten, die es hier mit derselben E-Mail-Adresse schon
      gibt, behalten ihr Passwort und ihre Zwei-Faktor-Anmeldung.

  notzugang [--email=ADRESSE] [--zwei-faktor-aus]
      Für einen Administrator, der sich nicht mehr anmelden kann: gibt einen Link aus,
      über den er ein neues Passwort festlegt (60 Minuten gültig).
`;

class Stop extends Error {}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      ordner: { type: "string" },
      datei: { type: "string" },
      ersetzen: { type: "boolean" },
      "als-kopie": { type: "boolean" },
      email: { type: "string" },
      "zwei-faktor-aus": { type: "boolean" },
      hilfe: { type: "boolean" },
    },
  });
  const command = positionals[0];
  if (!command || values.hilfe || positionals.length > 1 || !["sicherung", "einspielen", "notzugang"].includes(command)) {
    console.log(HELP);
    if (command && !values.hilfe) process.exitCode = 1;
    return;
  }
  const cfg = readConfig();
  const couch = await connectCouch(cfg);
  const store = createStore(couch, cfg.dbPrefix);
  const when = (iso: string) => new Date(iso).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" });
  const backup = async (folder: string, name = backupFileName()) => {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const file = join(folder, name);
    const { docs, tournaments } = await writeBackup(couch, cfg.dbPrefix, file);
    console.log(`Gesichert: ${file}\n  Turniere: ${tournaments}, Einträge insgesamt: ${docs}`);
  };

  if (command === "sicherung") {
    // No error: the nightly backup of a new installation also comes by here.
    if (!(await hasUsers())) return console.log("Es gibt noch keine Daten, die man sichern könnte.");
    await backup(resolve(values.ordner ?? "."));
  }

  if (command === "einspielen") {
    if (!values.datei) throw new Stop("Bitte die Datei angeben: --datei=PFAD");
    const file = resolve(values.datei);
    const info = await checkBackup(file).catch((e: Error) => {
      throw new Stop(`Die Datei ist keine vollständige Sicherung, es wurde nichts verändert. (${e.message})`);
    });
    if (await hasUsers()) {
      if (!values.ersetzen) throw new Stop("Es gibt schon Daten. Sollen sie ersetzt werden, ergänze --ersetzen. Es wurde nichts verändert.");
      console.log("Zuerst sichere ich den bisherigen Stand.");
      await backup(dirname(file), `vor-dem-einspielen-${backupFileName()}`);
    }
    const asCopy = !!values["als-kopie"];
    const { keptSignIns } = await restoreBackup(couch, cfg.dbPrefix, file, { asCopy });
    if (asCopy) console.log(`Die Einstellungen dieser Installation sind geblieben. Konten mit bisherigem Passwort: ${keptSignIns}.`);
    console.log(`Wiederhergestellt: Stand vom ${when(info.createdAt)}, Turniere: ${info.tournaments}.\nAlle müssen sich neu anmelden. Du kannst die App jetzt starten.`);
  }

  if (command === "notzugang") {
    const r = await emergencyAccess(store, cfg, { email: values.email, totpOff: values["zwei-faktor-aus"] });
    if ("link" in r) {
      console.log(`Link für ${r.name} (${r.email}), 60 Minuten gültig:\n\n  ${r.link}\n`);
      if (r.totp === "off") console.log("Die Zwei-Faktor-Anmeldung ist ausgeschaltet. Schalte sie nach dem Anmelden wieder ein.");
      if (r.totp === "on") console.log("Die Zwei-Faktor-Anmeldung bleibt an. Hast du auch dazu keinen Zugang, ergänze --zwei-faktor-aus.");
    } else {
      const problems = {
        none: "Kein passendes Administratorkonto gefunden.",
        locked: "Dieses Konto ist gesperrt. Ein anderer Administrator muss es zuerst entsperren.",
        several: `Es gibt mehrere Administratoren. Ergänze --email=ADRESSE mit einer von diesen:\n${r.emails?.map((e) => `  ${e}`).join("\n")}`,
      };
      throw new Stop(problems[r.problem]);
    }
  }

  /** Also right on a database server on which the app never ran. */
  async function hasUsers() {
    return !!(await couch.get(`/${cfg.dbPrefix}system`)) && (await store.anyUser());
  }
}

main().catch((e: Error) => {
  console.error(e instanceof Stop ? e.message : `Das hat nicht geklappt: ${e.message}`);
  process.exitCode = 1;
});
