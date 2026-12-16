// Backup of the whole installation in one file, and putting it back.
//
// Format: gzip, one JSON document per line. First line: what it is. Then per database one line with
// its rights, followed by its documents. Last line: the number of documents, so a file that was cut
// off is noticed BEFORE anything is replaced.
//
// The documents keep their revision history (like a replication): devices that were offline go on
// syncing with a restored server. Sessions and one-time links are left out, they should not come back.
// Database names are stored without the prefix, so a backup fits an installation with another one.
import { createReadStream, createWriteStream } from "node:fs";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";
import { isTournamentId } from "@tt/shared";
import type { Couch } from "./couch.ts";
import { createStore, type UserDoc } from "./store.ts";

const FORMAT = "torball-turniere-backup";
const VERSION = 1;
const BATCH = 100;
const LEFT_OUT = /^(_design\/|session:|token:|pairing:)/; // geheimnis-pruefung: erlaubt (Namensanfang von Dokumenten)

type Line =
  | { format: string; version: number; createdAt: string }
  | { db: string; security: unknown }
  | { doc: Record<string, unknown> }
  | { end: number };

const isOurs = (name: string) => name === "system" || (name.startsWith("t_") && isTournamentId(name.slice(2)));

/** This installation's databases without the prefix, the system database first. */
async function databases(couch: Couch, prefix: string) {
  const all = await couch.request<string[]>("GET", "/_all_dbs");
  return all
    .filter((d) => d.startsWith(prefix) && isOurs(d.slice(prefix.length)))
    .map((d) => d.slice(prefix.length))
    .sort((a, b) => Number(b === "system") - Number(a === "system") || a.localeCompare(b));
}

export async function* backupLines(couch: Couch, prefix: string): AsyncGenerator<string> {
  const line = (l: Line) => JSON.stringify(l) + "\n";
  let count = 0;
  yield line({ format: FORMAT, version: VERSION, createdAt: new Date().toISOString() });
  for (const name of await databases(couch, prefix)) {
    const db = `/${prefix}${name}`;
    yield line({ db: name, security: await couch.request("GET", `${db}/_security`) });
    for (let since: unknown = 0; ; ) {
      const page = await couch.request<{ results: { seq: unknown; id: string; changes: { rev: string }[] }[]; last_seq: unknown }>(
        "GET",
        `${db}/_changes?style=all_docs&limit=${BATCH}&since=${encodeURIComponent(String(since))}`,
      );
      if (!page.results.length) break;
      since = page.last_seq;
      const wanted = page.results.filter((r) => !LEFT_OUT.test(r.id)).flatMap((r) => r.changes.map((c) => ({ id: r.id, rev: c.rev })));
      if (!wanted.length) continue;
      const got = await couch.request<{ results: { docs: { ok?: Record<string, unknown>; error?: unknown }[] }[] }>("POST", `${db}/_bulk_get?revs=true`, { docs: wanted });
      for (const { ok } of got.results.flatMap((r) => r.docs)) {
        if (!ok) throw new Error(`A document in ${name} could not be read`);
        count++;
        yield line({ doc: ok });
      }
    }
  }
  yield line({ end: count });
}

export const backupFileName = (at = new Date()) => `torball-turniere-${at.toISOString().slice(0, 19).replace(/[:T]/g, "-")}.sicherung.gz`;

/** Only the owner may read the file: it holds password hashes and access data. Never overwrites one. */
export async function writeBackup(couch: Couch, prefix: string, file: string) {
  await pipeline(Readable.from(backupLines(couch, prefix)), createGzip(), createWriteStream(file, { mode: 0o600, flags: "wx" }));
  return await checkBackup(file);
}

async function* readLines(file: string): AsyncGenerator<Line> {
  const gunzip = createGunzip();
  const source = createReadStream(file);
  source.on("error", (e) => gunzip.destroy(e));
  for await (const text of createInterface({ input: source.pipe(gunzip), crlfDelay: Infinity })) yield JSON.parse(text) as Line;
}

/** Reads the whole file once. Throws if it is not a complete backup. */
export async function checkBackup(file: string) {
  let first = true;
  let docs = 0;
  let end: number | undefined;
  let createdAt = "";
  let dbs = 0;
  try {
    for await (const l of readLines(file)) {
      if (first) {
        if (!("format" in l) || l.format !== FORMAT || l.version !== VERSION) throw new Error("not a backup of this app");
        createdAt = l.createdAt;
        first = false;
      } else if ("db" in l) {
        if (!isOurs(l.db)) throw new Error("unknown database");
        dbs++;
      } else if ("doc" in l) docs++;
      else if ("end" in l) end = l.end;
    }
  } catch (cause) {
    throw new Error("The file is not a readable backup", { cause });
  }
  if (first || end !== docs || !dbs) throw new Error("The backup is not complete");
  return { createdAt, docs, tournaments: dbs - 1 };
}

/** How somebody signs in. */
const signIn = ({ passwordHash, totp, totpPending, failedLogins, cooldownUntil }: UserDoc) => ({ passwordHash, totp, totpPending, failedLogins, cooldownUntil });
const SETTINGS = "settings:site";

/**
 * Removes what is there and puts the backup in its place. The app must not run meanwhile.
 * asCopy: the backup comes from ANOTHER installation. This one then keeps its settings (address, mail,
 * legal notice), and accounts that exist here with the same e-mail address keep their password and second factor.
 */
export async function restoreBackup(couch: Couch, prefix: string, file: string, { asCopy = false } = {}) {
  await checkBackup(file);
  const store = createStore(couch, prefix);
  const system = `/${prefix}system`;
  const known = asCopy && (await couch.get(system)) ? (await store.findAll<UserDoc>({ docType: "user" })).filter((u) => u.passwordHash) : [];
  const ownSettings = asCopy ? await couch.get(`${system}/${SETTINGS}`) : null;
  for (const name of await databases(couch, prefix)) await couch.request("DELETE", `/${prefix}${name}`);
  let db = "";
  let batch: unknown[] = [];
  const flush = async () => {
    if (!batch.length) return;
    const refused = await couch.request<unknown[]>("POST", `${db}/_bulk_docs`, { new_edits: false, docs: batch });
    if (refused.length) throw new Error(`${refused.length} documents were refused in ${db}`);
    batch = [];
  };
  for await (const l of readLines(file)) {
    if ("db" in l) {
      await flush();
      db = `/${prefix}${l.db}`;
      await couch.request("PUT", db);
      await couch.request("PUT", `${db}/_security`, l.security);
    } else if ("doc" in l) {
      batch.push(l.doc);
      if (batch.length >= BATCH) await flush();
    }
  }
  await flush();

  let kept = 0;
  if (asCopy) {
    await store.init();
    for (const u of await store.findAll<UserDoc>({ docType: "user" })) {
      const here = known.find((k) => k.email === u.email);
      if (!here) continue;
      await couch.request("PUT", `${system}/${u._id}`, { ...u, ...signIn(here) });
      kept++;
    }
    const theirs = await couch.get(`${system}/${SETTINGS}`);
    if (ownSettings) await couch.request("PUT", `${system}/${SETTINGS}`, { ...ownSettings, _rev: theirs?._rev });
    else if (theirs) await couch.request("DELETE", `${system}/${SETTINGS}?rev=${theirs._rev}`);
  }
  // The validation rules of the tournaments come back with the next start (main.ts).
  return { keptSignIns: kept };
}
