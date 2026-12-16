// End-to-end through the real server against a real CouchDB (needs apps/server/.env.test, see
// docs/development.md). Skips itself without it. Everything uses the prefix tttest_ and is removed.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { FastifyInstance } from "fastify";
import PouchDB from "pouchdb";
import memory from "pouchdb-adapter-memory";
import { ACTIONS, DOC_TYPES, ROLES, can, couchRole, tournamentDbName, createClock, eventId } from "@tt/shared";
import { readConfig, type Config } from "./config.ts";
import { connectCouch, type Couch } from "./couch.ts";
import { createStore } from "./store.ts";
import { buildApp } from "./app.ts";
import { emptyTrash, TRASH_DAYS } from "./trash.ts";

PouchDB.plugin(memory);
const enabled = !!process.env.COUCH_URL && process.env.DB_PREFIX === "tttest_";
let cfg: Config, couch: Couch, app: FastifyInstance, base: string;

async function cleanup() {
  const dbs = await couch.request<string[]>("GET", "/_all_dbs");
  for (const d of dbs.filter((x) => x.startsWith("tttest_"))) await couch.request("DELETE", `/${d}`);
}

before(async () => {
  if (!enabled) return;
  cfg = readConfig();
  couch = await connectCouch(cfg);
  await cleanup();
  const store = createStore(couch, cfg.dbPrefix);
  await store.init();
  app = await buildApp(cfg, couch, store);
  await app.listen({ port: 0, host: "127.0.0.1" });
  const addr = app.server.address();
  base = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
});
after(async () => {
  if (!enabled) return;
  await app.close();
  await cleanup();
});

/** A tiny browser: keeps its cookie. */
function client() {
  let cookie = "";
  const call = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(base + path, {
      method,
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = r.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0]!;
    const json = await r.json().catch(() => null);
    return { status: r.status, json };
  };
  const remote = (db: string) =>
    new PouchDB(`${base}/db/${db}`, {
      skip_setup: true,
      fetch: (url: string | Request, opts?: RequestInit) => {
        const h = new Headers(opts?.headers);
        h.set("cookie", cookie);
        return PouchDB.fetch(url, { ...opts, headers: h });
      },
    });
  return { call, remote };
}

const PW = "a-long-enough-test-passphrase";
const admin = client();
let tid = "";
let db = "";

test("setup creates exactly one admin, then is closed", { skip: !enabled }, async () => {
  assert.deepEqual((await admin.call("GET", "/api/setup")).json, { needed: true, codeRequired: false });
  assert.equal((await admin.call("POST", "/api/setup", { name: "Ada", email: "ada@example.org", password: "short" })).status, 400);
  const ok = await admin.call("POST", "/api/setup", { name: "Ada", email: "Ada@Example.org", password: PW });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.globalRole, "admin");
  assert.equal((await client().call("POST", "/api/setup", { name: "Eve", email: "eve@example.org", password: PW })).status, 409);
  assert.equal((await admin.call("GET", "/api/me")).json.email, "ada@example.org");
});

test("login with wrong password fails the same way as an unknown account", { skip: !enabled }, async () => {
  const a = await client().call("POST", "/api/login", { email: "ada@example.org", password: "wrong-password-123" });
  const b = await client().call("POST", "/api/login", { email: "nobody@example.org", password: "wrong-password-123" });
  assert.equal(a.status, 401);
  assert.deepEqual(a.json, b.json);
});

test("a tournament gets its own database; strangers do not see it", { skip: !enabled }, async () => {
  const r = await admin.call("POST", "/api/tournaments", { name: "Hallencup", date: "2027-01-16", venue: "Landshut" });
  assert.equal(r.status, 201);
  tid = r.json.id;
  db = tournamentDbName(cfg.dbPrefix, tid);
  const sec = await couch.request("GET", `/${db}/_security`);
  assert.equal(sec.torball.tournamentId, tid);
  assert.equal((await admin.call("GET", "/api/tournaments")).json[0].name, "Hallencup");
  assert.equal((await admin.call("GET", "/api/tournaments")).json[0].venue, "Landshut");
  assert.equal((await client().call("GET", `/api/tournaments/${tid}`)).status, 401);
});

test("a changed name and date show up in the list", { skip: !enabled }, async () => {
  const doc = await couch.request("GET", `/${db}/tournament`);
  await couch.request("PUT", `/${db}/tournament`, { ...doc, name: "Hallencup neu", date: "2027-01-17" });
  const [entry] = (await admin.call("GET", "/api/tournaments")).json;
  assert.equal(entry.name, "Hallencup neu");
  assert.equal(entry.date, "2027-01-17");
  assert.equal((await admin.call("GET", `/api/tournaments/${tid}`)).json.name, "Hallencup neu");
});

// Helper: create a user directly (account invitation is not built yet).
async function makeUser(email: string) {
  const store = createStore(couch, cfg.dbPrefix);
  const { hashPassword } = await import("./auth.ts");
  await store.put({
    _id: `user:${email}`,
    docType: "user",
    email,
    name: email.split("@")[0]!,
    globalRole: "user",
    passwordHash: await hashPassword(PW),
    createdAt: new Date().toISOString(),
  });
  const c = client();
  assert.equal((await c.call("POST", "/api/login", { email, password: PW })).status, 200);
  return c;
}

test("only the lead grants rights, to people they may see; a tournament keeps one lead", { skip: !enabled }, async () => {
  const pro = await makeUser("pro@example.org");
  assert.equal((await pro.call("GET", `/api/tournaments/${tid}`)).status, 404, "not a member yet");
  assert.equal((await admin.call("PUT", `/api/tournaments/${tid}/members`, { userId: "user:pro@example.org", role: "protocol" })).status, 200);
  assert.equal((await pro.call("GET", `/api/tournaments/${tid}`)).json.role, "protocol");
  assert.equal((await pro.call("PUT", `/api/tournaments/${tid}/members`, { userId: "user:pro@example.org", role: "lead" })).status, 403);
  assert.equal((await admin.call("PUT", `/api/tournaments/${tid}/members`, { userId: "user:missing", role: "reader" })).status, 404);

  // Without being admin: only who shares a tournament the person leads, and nobody else by guessing the id.
  await makeUser("stranger@example.org");
  const own = (await pro.call("POST", "/api/tournaments", { name: "Eigenes" })).json.id;
  const listed = async () => (await pro.call("GET", `/api/tournaments/${own}/candidates`)).json.map((x: { userId: string }) => x.userId);
  assert.deepEqual(await listed(), [], "taking part in a tournament shows nobody");
  assert.equal((await pro.call("PUT", `/api/tournaments/${own}/members`, { userId: "user:stranger@example.org", role: "reader" })).status, 404);
  await admin.call("PUT", `/api/tournaments/${own}/members`, { userId: "user:stranger@example.org", role: "reader" });
  assert.deepEqual(await listed(), ["user:stranger@example.org"]);
  assert.equal((await pro.call("GET", `/api/tournaments/${tid}/candidates`)).status, 403);
});

test("a device replicates through the server; the database enforces the role", { skip: !enabled }, async () => {
  const lead = admin.remote(db);
  await lead.put({ _id: "team:a", docType: "team", tournamentId: tid, name: "Hoffeld" });

  const pro = await makeUser("pro2@example.org");
  await admin.call("PUT", `/api/tournaments/${tid}/members`, { userId: "user:pro2@example.org", role: "protocol" });
  const device = new PouchDB(`device-${Date.now()}`, { adapter: "memory" });
  await device.replicate.from(pro.remote(db));
  assert.equal(((await device.get("team:a")) as { name: string }).name, "Hoffeld");

  const clock = createClock("dev1");
  for (let i = 0; i < 10; i++) await device.put({ _id: eventId("g1", clock.tick()), docType: "event", tournamentId: tid, gameId: "g1", type: "W" });
  await device.put({ ...(await device.get("team:a")), name: "renamed offline" });
  const up = await device.replicate.to(pro.remote(db));
  assert.equal(up.docs_written, 10);
  assert.equal(up.doc_write_failures, 1, "the protocol role may not rename a team");
  assert.equal((await couch.request("GET", `/${db}/team:a`)).name, "Hoffeld");
});

test("helpers without an account record with a code, for this tournament only, until the link is replaced", { skip: !enabled }, async () => {
  const links = `/api/tournaments/${tid}/helpers`;
  assert.equal((await client().call("POST", `${links}/recorder`, {})).status, 401);
  assert.equal((await admin.call("POST", `${links}/lead`, {})).status, 400, "never the lead role");
  const { code } = (await admin.call("POST", `${links}/recorder`, {})).json;
  assert.match(code, /^\w{4}-\w{4}-\w{4}$/);
  assert.equal((await admin.call("GET", links)).json.links[0].code, code, "the lead can show it again");

  const helper = client();
  assert.equal((await helper.call("POST", "/api/helper/enter", { code: "AAAA-AAAA-AAAA" })).status, 404);
  assert.equal((await helper.call("POST", "/api/helper/enter", { code: { $gt: "" } })).status, 404, "no query operators");
  assert.equal((await helper.call("POST", "/api/helper/enter", { code: ` ${code.toLowerCase().replaceAll("-", " ")} ` })).status, 200);
  assert.deepEqual((await helper.call("GET", "/api/me")).json.helper, { tournamentId: tid, role: "recorder" });
  assert.equal((await helper.call("GET", `/api/tournaments/${tid}`)).json.role, "recorder");

  // Nothing beyond this tournament and role.
  const other = (await admin.call("POST", "/api/tournaments", { name: "Anderes" })).json.id;
  assert.equal((await helper.call("GET", `/api/tournaments/${other}`)).status, 404);
  assert.equal((await helper.call("GET", `/db/${tournamentDbName(cfg.dbPrefix, other)}`)).status, 404);
  for (const [method, path] of [
    ["GET", "/api/tournaments"], ["POST", "/api/tournaments"], ["GET", "/api/users"], ["GET", "/api/instances"],
    ["GET", "/api/link"], ["GET", links], ["POST", `${links}/recorder`], ["GET", `/api/tournaments/${tid}/members`],
    ["DELETE", `/api/tournaments/${tid}/checkout`], ["POST", "/api/me/password"],
  ] as const) {
    assert.equal((await helper.call(method, path, method === "GET" ? undefined : { name: "x" })).status, 403, `${method} ${path}`);
  }
  const remote = helper.remote(db);
  await remote.put({ _id: "result:h1", docType: "result", tournamentId: tid, gameId: "game:h1", scoreA: 1, scoreB: 0 });
  await assert.rejects(remote.put({ _id: "team:h1", docType: "team", tournamentId: tid, name: "Nein" }));

  // Replacing the link signs out whoever used the old one.
  const next = (await admin.call("POST", `${links}/recorder`, {})).json.code;
  assert.notEqual(next, code);
  assert.equal((await helper.call("GET", "/api/me")).status, 401);
  assert.equal((await helper.call("GET", `/db/${db}`)).status, 401);
  assert.equal((await helper.call("POST", "/api/helper/enter", { code })).status, 404);
  assert.equal((await helper.call("POST", "/api/helper/enter", { code: next })).status, 200);
  await admin.call("DELETE", `${links}/recorder`, {});
  assert.equal((await helper.call("GET", "/api/me")).status, 401);
});

test("without signing in only released parts are visible", { skip: !enabled }, async () => {
  const { id } = (await admin.call("POST", "/api/tournaments", { name: "Offener Cup", date: "2027-02-06" })).json;
  const open = `/${tournamentDbName(cfg.dbPrefix, id)}`;
  const guest = client();
  assert.equal((await guest.call("GET", `/api/public/tournaments/${tid}`)).status, 404, "nothing released");
  await couch.request("PUT", `${open}/player:1`, { docType: "player", tournamentId: id, teamId: "team:1", lastName: "Geheim" });
  await couch.request("PUT", `${open}/setting:public`, { docType: "setting", tournamentId: id, value: { info: true, schedule: true } });
  const r = await guest.call("GET", `/api/public/tournaments/${id}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.parts, ["info", "schedule"]);
  assert.doesNotMatch(JSON.stringify(r.json), /Geheim/);
  const list = (await guest.call("GET", "/api/public/tournaments")).json;
  assert.deepEqual(list.map((x: { name: string }) => x.name), ["Offener Cup"]);
  assert.equal((await guest.call("GET", "/api/public/tournaments/nonsense")).status, 404);
  assert.equal((await guest.call("GET", `/api/tournaments/${id}`)).status, 401);
});

test("the proxy only lets tournament data through", { skip: !enabled }, async () => {
  const get = async (path: string) => (await fetch(base + path, { headers: {} })).status;
  assert.equal(await get(`/db/${db}`), 401, "not signed in");
  const pro = await makeUser("pro3@example.org");
  await admin.call("PUT", `/api/tournaments/${tid}/members`, { userId: "user:pro3@example.org", role: "reader" });
  const r = (p: string) => fetchAs(pro, p);
  assert.equal(await r(`/db/${db}/_security`), 403);
  assert.equal(await r(`/db/${db}/_design/torball`), 403);
  assert.equal(await r(`/db/${cfg.dbPrefix}system/_all_docs`), 404);
  assert.equal(await r(`/db/_users/_all_docs`), 404);
  assert.equal(await r(`/db/${db}/team:a`), 200, "a reader reads");
});

async function fetchAs(c: ReturnType<typeof client>, path: string) {
  return (await c.call("GET", path)).status;
}

test("every row of the permissions table holds in the database", { skip: !enabled }, async () => {
  // Directly with proxy headers (fast); the chain through the server is covered above.
  let n = 0;
  const failures: string[] = [];
  for (const role of ROLES) {
    const headers = { "content-type": "application/json", ...couch.proxyHeaders(`perm-${role}`, [couchRole(tid, role)]) };
    for (const type of DOC_TYPES) {
      for (const action of ACTIONS) {
        const id = `${type}:perm${++n}`;
        const doc = { docType: type, tournamentId: tid };
        let status: number;
        if (action === "create") {
          status = (await fetch(`${cfg.couchUrl}/${db}/${encodeURIComponent(id)}`, { method: "PUT", headers, body: JSON.stringify(doc) })).status;
        } else {
          const { rev } = await couch.request("PUT", `/${db}/${encodeURIComponent(id)}`, doc);
          const url = `${cfg.couchUrl}/${db}/${encodeURIComponent(id)}`;
          status =
            action === "update"
              ? (await fetch(url, { method: "PUT", headers, body: JSON.stringify({ ...doc, _rev: rev, x: 1 }) })).status
              : (await fetch(`${url}?rev=${rev}`, { method: "DELETE", headers })).status;
        }
        const expected = can([role], type, action) ? (action === "delete" ? 200 : 201) : 403;
        if (status !== expected) failures.push(`${role} ${action} ${type}: ${status}, expected ${expected}`);
      }
    }
  }
  assert.deepEqual(failures, []);
  assert.equal(n, ROLES.length * DOC_TYPES.length * ACTIONS.length);
});

test("a closed tournament takes nothing from helpers; the trash gives back and forgets", { skip: !enabled }, async () => {
  const made = await admin.call("POST", "/api/tournaments", { name: "Abschluss" });
  const id = made.json.id as string;
  const name = (await admin.call("GET", `/api/tournaments/${id}`)).json.db as string;
  const link = await admin.call("POST", `/api/tournaments/${id}/helpers/recorder`, {});
  const helper = client();
  assert.equal((await helper.call("POST", "/api/helper/enter", { code: link.json.code })).status, 200);
  const result = (n: number) => ({ _id: `result:${n}`, docType: "result", tournamentId: id, gameId: `game:${n}`, a: 1, b: 0 });
  const write = async (who: ReturnType<typeof client>, doc: object) => (await who.call("POST", `/db/${name}/_bulk_docs`, { docs: [doc] })).json[0];
  const listed = async () => (await admin.call("GET", "/api/tournaments")).json.find((x: { id: string }) => x.id === id);
  assert.equal((await listed()).started, false);
  assert.ok((await write(helper, result(1))).ok);
  assert.deepEqual([(await listed()).started, (await listed()).closed], [true, false]);
  const t = (await admin.call("GET", `/db/${name}/tournament`)).json;
  assert.ok((await write(admin, { ...t, closedAt: "2027-01-01T00:00:00Z" })).ok);
  assert.deepEqual([(await listed()).started, (await listed()).closed], [true, true]);
  assert.equal((await write(helper, result(2))).error, "forbidden");
  assert.ok((await write(admin, result(3))).ok, "the lead can still correct");

  const stranger = client();
  assert.equal((await stranger.call("DELETE", `/api/tournaments/${id}`, {})).status, 401);
  assert.equal((await helper.call("DELETE", `/api/tournaments/${id}`, {})).status, 403);
  assert.equal((await admin.call("DELETE", `/api/tournaments/${id}`, {})).status, 200);
  assert.equal((await admin.call("GET", `/api/tournaments/${id}`)).status, 404);
  assert.equal((await admin.call("GET", `/db/${name}`)).status, 404);
  assert.equal((await helper.call("GET", `/db/${name}`)).status, 404);
  assert.ok(!(await admin.call("GET", "/api/tournaments")).json.some((x: { id: string }) => x.id === id));
  assert.equal((await admin.call("POST", `/api/trash/${id}/restore`, {})).status, 200);
  assert.equal((await helper.call("GET", `/db/${name}`)).status, 200);

  await admin.call("DELETE", `/api/tournaments/${id}`, {});
  const deps = { cfg, couch, store: createStore(couch, cfg.dbPrefix) };
  assert.equal(await emptyTrash(deps), 0, "not yet");
  assert.equal(await emptyTrash(deps, Date.now() + (TRASH_DAYS + 1) * 86400000), 1);
  assert.ok(!(await couch.request<string[]>("GET", "/_all_dbs")).includes(name));
  assert.deepEqual((await admin.call("GET", "/api/trash")).json, []);
});

test("master data: admins and managers write, everybody reads, contacts only for those two", { skip: !enabled }, async () => {
  const club = await admin.call("POST", "/api/master/club", { name: " TSV Muster ", contactPhone: "123", docType: "user", passwordHash: "x" });
  assert.equal(club.status, 201);
  assert.deepEqual(Object.keys(club.json).sort(), ["contactPhone", "id", "name"], "only known fields");
  const path = (kind: string, id: string) => `/api/master/${kind}/${encodeURIComponent(id)}`;
  const team = await admin.call("POST", "/api/master/clubTeam", { name: "Muster I", clubId: club.json.id });
  assert.equal((await admin.call("POST", "/api/master/clubTeam", { name: "X", clubId: "user:first" })).status, 400);
  assert.equal((await admin.call("DELETE", path("club", club.json.id), {})).status, 409);
  assert.equal((await admin.call("PUT", path("club", "user:first"), { name: "Gotcha" })).status, 404, "an id of another kind of document");
  assert.equal((await admin.call("DELETE", path("club", "user:first"), {})).status, 404);
  assert.equal((await admin.call("PUT", path("club", club.json.id), { name: "" })).status, 400);

  const user = await makeUser("master@example.org");
  assert.equal((await user.call("POST", "/api/master/club", { name: "No" })).status, 403);
  const seen = (await user.call("GET", "/api/master")).json;
  assert.deepEqual(seen.club, [{ id: club.json.id, name: "TSV Muster" }]);
  assert.equal((await client().call("GET", "/api/master")).status, 401);
  assert.equal((await admin.call("DELETE", path("clubTeam", team.json.id), {})).status, 200);
  assert.equal((await admin.call("DELETE", path("club", club.json.id), {})).status, 200);
});

test("own tournament modes: everybody uses them, admins and managers keep them", { skip: !enabled }, async () => {
  const value = { groups: 2, finals: 4, third: true, placement: false };
  const made = await admin.call("POST", "/api/modes", { name: "Pokal", value: { ...value, docType: "user" } });
  assert.equal(made.status, 201);
  assert.deepEqual(made.json.value, value, "only known fields");
  assert.equal((await admin.call("POST", "/api/modes", { name: "X", value: { groups: 7 } })).status, 400);
  const user = await makeUser("modes@example.org");
  assert.equal((await user.call("GET", "/api/modes")).json.length, 1);
  assert.equal((await user.call("POST", "/api/modes", { name: "Y", value })).status, 403);
  assert.equal((await user.call("DELETE", `/api/modes/${made.json.id}`, {})).status, 403);
  assert.equal((await client().call("GET", "/api/modes")).status, 401);
  assert.equal((await admin.call("DELETE", "/api/modes/user:first", {})).status, 404, "an id of another kind of document");
  assert.equal((await admin.call("DELETE", `/api/modes/${made.json.id}`, {})).status, 200);
});

test("standard rules: admins change them, a new tournament gets a copy", { skip: !enabled }, async () => {
  const rulesOf = async (body: object) => {
    const { id } = (await admin.call("POST", "/api/tournaments", body)).json;
    const { db } = (await admin.call("GET", `/api/tournaments/${id}`)).json;
    return { get: () => admin.call("GET", `/db/${db}/setting:rules`) };
  };
  assert.equal((await (await rulesOf({ name: "Vorher" })).get()).status, 404, "nothing to copy yet");

  assert.equal((await admin.call("PUT", "/api/standard-rules", { halfMinutes: 7 })).status, 200);
  assert.deepEqual((await admin.call("PUT", "/api/standard-rules", { pointsWin: 3, mode: "double", docType: "user" })).json.value, { halfMinutes: 7, pointsWin: 3 });
  assert.equal((await admin.call("PUT", "/api/standard-rules", { halfMinutes: 0 })).status, 400);

  const first = await rulesOf({ name: "Mit Vorgabe" });
  const { value } = (await first.get()).json;
  assert.deepEqual([value.halfMinutes, value.pointsWin, value.halves, value.mode], [7, 3, 2, "single"], "the mode is no standard rule");
  assert.equal((await (await rulesOf({ name: "Spieltag 2", nextMatchday: true })).get()).status, 404, "copied from the matchday before");

  const user = await makeUser("rules@example.org");
  assert.deepEqual((await user.call("GET", "/api/standard-rules")).json.value, { halfMinutes: 7, pointsWin: 3 });
  assert.equal((await user.call("PUT", "/api/standard-rules", { halfMinutes: 5 })).status, 403);
  assert.equal((await user.call("DELETE", "/api/standard-rules", {})).status, 403);
  assert.equal((await client().call("GET", "/api/standard-rules")).status, 401);

  assert.deepEqual((await admin.call("DELETE", "/api/standard-rules", {})).json.value, {});
  assert.equal((await first.get()).json.value.halfMinutes, 7, "an existing tournament keeps its copy");
});
