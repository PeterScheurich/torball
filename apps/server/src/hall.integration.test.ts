// A tournament travels from the central server into a hall and back: two app servers in this test,
// both against the test CouchDB with their own prefixes (tttest_c_ central, tttest_h_ hall).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { FastifyInstance } from "fastify";
import { tournamentDbName } from "@tt/shared";
import { readConfig, type Config } from "./config.ts";
import { connectCouch, type Couch } from "./couch.ts";
import { createStore } from "./store.ts";
import { buildApp } from "./app.ts";

const enabled = !!process.env.COUCH_URL && process.env.DB_PREFIX === "tttest_";
const PW = "a-long-enough-test-passphrase";

interface Side {
  cfg: Config;
  app: FastifyInstance;
  base: string;
}
let couch: Couch;
let central: Side;
let hall: Side;

async function cleanup() {
  const dbs = await couch.request<string[]>("GET", "/_all_dbs");
  for (const d of dbs.filter((x) => x.startsWith("tttest_c_") || x.startsWith("tttest_h_"))) await couch.request("DELETE", `/${d}`);
}

async function start(prefix: string): Promise<Side> {
  const cfg = { ...readConfig(), dbPrefix: prefix };
  const store = createStore(couch, prefix);
  await store.init();
  const app = await buildApp(cfg, couch, store);
  await app.listen({ port: 0, host: "127.0.0.1" });
  const a = app.server.address();
  return { cfg, app, base: `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}` };
}

before(async () => {
  if (!enabled) return;
  couch = await connectCouch(readConfig());
  await cleanup();
  central = await start("tttest_c_");
  hall = await start("tttest_h_");
});
after(async () => {
  if (!enabled) return;
  await hall?.app.close();
  await central?.app.close();
  await cleanup();
});

function client(side: () => Side) {
  let cookie = "";
  return async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const r = await fetch(side().base + path, {
      method,
      headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = r.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0]!;
    return { status: r.status, json: (await r.json().catch(() => null)) as any };
  };
}

async function until(what: string, check: () => Promise<boolean>, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 300));
  }
  assert.fail(`timed out: ${what}`);
}

const lead = client(() => central);
const hallAdmin = client(() => hall);
let tid = "";
const cdb = () => `/${tournamentDbName("tttest_c_", tid)}`;
const hdb = () => `/${tournamentDbName("tttest_h_", tid)}`;

test("a tournament goes into the hall, is played there and comes back", { skip: !enabled }, async () => {
  // Central: lead, tournament, one team.
  await lead("POST", "/api/setup", { name: "Zentrale", email: "lead@example.org", password: PW });
  tid = (await lead("POST", "/api/tournaments", { name: "Hallencup", date: "2027-01-16" })).json.id;
  assert.equal((await lead("PUT", `/db/${cdb().slice(1)}/team:a`, { docType: "team", tournamentId: tid, name: "Hoffeld" })).status, 201);

  // Pairing needs the password; the code works once.
  assert.equal((await lead("POST", "/api/instances/pairing", { password: "wrong-password-xyz" })).status, 403);
  const { code } = (await lead("POST", "/api/instances/pairing", { password: PW })).json;

  // Hall: own admin, link with the code.
  await hallAdmin("POST", "/api/setup", { name: "Halle", email: "halle@example.org", password: PW });
  const linked = await hallAdmin("POST", "/api/link", { serverUrl: central.base, code, name: "Halle Hoffeld" });
  assert.equal(linked.status, 200, JSON.stringify(linked.json));
  assert.equal(linked.json.ownerName, "Zentrale");
  const again = await fetch(`${central.base}/api/instances/redeem`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code }),
  });
  assert.equal(again.status, 404, "a pairing code works once");

  const offered = (await hallAdmin("GET", "/api/link/tournaments")).json;
  assert.deepEqual(offered.map((t: { id: string }) => t.id), [tid]);

  await lead("POST", "/api/master/club", { name: "BSV Muster", contactPhone: "123" });
  // Check out: the hall gets the data, the central server is locked - even for the lead.
  assert.equal((await hallAdmin("POST", `/api/link/checkout/${tid}`)).status, 201);
  const clubs = (await hallAdmin("GET", "/api/master")).json.club;
  assert.equal(clubs.length, 1);
  assert.equal(clubs[0].contactPhone, undefined, "contact data stays on the central server");
  await until("team arrives in the hall", async () => !!(await couch.get(`${hdb()}/team:a`)));
  const locked = await lead("PUT", `/db/${cdb().slice(1)}/team:b`, { docType: "team", tournamentId: tid, name: "Landshut" });
  assert.equal(locked.status, 403);
  assert.match(locked.json.reason, /checked out/);
  assert.equal((await lead("GET", `/api/tournaments/${tid}`)).json.checkedOutTo.name, "Halle Hoffeld");

  // In the hall: work as usual; changes travel up while connected.
  assert.equal((await hallAdmin("PUT", `/db/${hdb().slice(1)}/team:b`, { docType: "team", tournamentId: tid, name: "Landshut" })).status, 201);
  await until("hall change reaches the central server", async () => !!(await couch.get(`${cdb()}/team:b`)));

  // Give back: last changes go up, central unlocked, hall copy read-only.
  assert.equal((await hallAdmin("PUT", `/db/${hdb().slice(1)}/result:1`, { docType: "result", tournamentId: tid, a: 3, b: 0 })).status, 201);
  const released = await hallAdmin("POST", `/api/link/release/${tid}`);
  assert.equal(released.status, 200, JSON.stringify(released.json));
  assert.equal((await couch.get<{ a: number }>(`${cdb()}/result:1`))?.a, 3, "last change arrived before release");
  assert.equal((await lead("PUT", `/db/${cdb().slice(1)}/team:c`, { docType: "team", tournamentId: tid, name: "Kassel" })).status, 201);
  assert.equal((await hallAdmin("PUT", `/db/${hdb().slice(1)}/team:d`, { docType: "team", tournamentId: tid, name: "x" })).status, 403);
  assert.equal((await hallAdmin("GET", `/api/tournaments/${tid}`)).json.hall.state, "released");
});

test("the hall token only reaches the tournament it holds, and no design documents", { skip: !enabled }, async () => {
  const link = await couch.get<{ token: string }>(`/tttest_h_system/link:central`);
  const bearer = { authorization: `Bearer ${link!.token}` };
  // After release: no access at all.
  assert.equal((await lead("GET", `/db/${cdb().slice(1)}/team:a`, undefined, bearer)).status, 404);
  // Another tournament of the same lead, never checked out: no access.
  const other = (await lead("POST", "/api/tournaments", { name: "Anderes" })).json.id;
  assert.equal((await fetch(`${central.base}/db/${tournamentDbName("tttest_c_", other)}/tournament`, { headers: bearer })).status, 404);
  // Held tournament: data yes, the validation rules no.
  assert.equal((await hallAdmin("POST", `/api/link/checkout/${other}`)).status, 201);
  const otherDb = tournamentDbName("tttest_c_", other);
  assert.equal((await fetch(`${central.base}/db/${otherDb}/tournament`, { headers: bearer })).status, 200);
  const design = await fetch(`${central.base}/db/${otherDb}/_design/torball`, {
    method: "PUT",
    headers: { ...bearer, "content-type": "application/json" },
    body: JSON.stringify({ validate_doc_update: "function(){}" }),
  });
  assert.equal(design.status, 403);
  // A foreign document type is refused even for the holder (structure rules apply to everyone).
  const foreign = await fetch(`${central.base}/db/${otherDb}/user:x`, {
    method: "PUT",
    headers: { ...bearer, "content-type": "application/json" },
    body: JSON.stringify({ docType: "user", tournamentId: other }),
  });
  assert.equal(foreign.status, 403);
  // Lead's emergency exit on the central server.
  assert.equal((await lead("DELETE", `/api/tournaments/${other}/checkout`)).status, 200);
  assert.equal((await fetch(`${central.base}/db/${otherDb}/tournament`, { headers: bearer })).status, 404);
  // The hall notices: its copy becomes read-only instead of hanging "active" forever.
  const lost = await hallAdmin("POST", `/api/link/release/${other}`);
  assert.equal(lost.json.releasedCentrally, true, JSON.stringify(lost.json));
  assert.equal((await hallAdmin("GET", `/api/tournaments/${other}`)).json.hall.state, "released");
});

// Security review 2026-12-17: the database proxy took the hall token alone. A hall of a locked account
// kept reading and writing the tournament it held; every other hall route already refused it.
test("a hall of a locked account gets nothing from the database either", { skip: !enabled }, async () => {
  const link = await couch.get<{ token: string }>(`/tttest_h_system/link:central`);
  const bearer = { authorization: `Bearer ${link!.token}` };
  const id = (await lead("POST", "/api/tournaments", { name: "Gesperrt" })).json.id;
  assert.equal((await hallAdmin("POST", `/api/link/checkout/${id}`)).status, 201);
  const url = `${central.base}/db/${tournamentDbName("tttest_c_", id)}/tournament`;
  assert.equal((await fetch(url, { headers: bearer })).status, 200);

  const inst = (await couch.request<{ docs: { ownerId: string }[] }>("POST", "/tttest_c_system/_find", { selector: { docType: "instance" }, limit: 5 })).docs[0]!;
  const ownerPath = `/tttest_c_system/${encodeURIComponent(inst.ownerId)}`;
  const owner = (await couch.get<Record<string, unknown>>(ownerPath))!;
  await couch.request("PUT", ownerPath, { ...owner, locked: true });
  try {
    assert.equal((await fetch(url, { headers: bearer })).status, 403);
  } finally {
    const now = (await couch.get<Record<string, unknown>>(ownerPath))!;
    await couch.request("PUT", ownerPath, { ...now, locked: false });
  }
  assert.equal((await fetch(url, { headers: bearer })).status, 200);
  assert.equal((await lead("DELETE", `/api/tournaments/${id}/checkout`)).status, 200);
  await hallAdmin("POST", `/api/link/release/${id}`);
});
