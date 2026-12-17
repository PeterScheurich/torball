// Invitations, password reset, cooldown and who sees whom - against the test CouchDB, prefix tttest_a_.
// Without mail the links come back in the response, which is how these tests read them.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { FastifyInstance } from "fastify";
import { readConfig, type Config } from "./config.ts";
import { connectCouch, type Couch } from "./couch.ts";
import { createStore } from "./store.ts";
import { buildApp } from "./app.ts";
import { totpCode } from "./totp.ts";

const enabled = !!process.env.COUCH_URL && process.env.DB_PREFIX === "tttest_";
const PW = "a-long-enough-test-passphrase";
let couch: Couch, app: FastifyInstance, base: string;

async function cleanup() {
  const dbs = await couch.request<string[]>("GET", "/_all_dbs");
  for (const d of dbs.filter((x) => x.startsWith("tttest_a_"))) await couch.request("DELETE", `/${d}`);
}

before(async () => {
  if (!enabled) return;
  const cfg: Config = { ...readConfig(), dbPrefix: "tttest_a_", publicUrl: "https://turniere.example.org" };
  couch = await connectCouch(cfg);
  await cleanup();
  const store = createStore(couch, cfg.dbPrefix);
  await store.init();
  app = await buildApp(cfg, couch, store);
  await app.listen({ port: 0, host: "127.0.0.1" });
  const a = app.server.address();
  base = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`;
});
after(async () => {
  if (!enabled) return;
  await app.close();
  await cleanup();
});

let clients = 0;
function client() {
  let cookie = "";
  // Every client its own address, as behind a proxy: otherwise the limit per address hits the tests.
  const ip = `10.0.0.${++clients}`;
  return async (method: string, path: string, body?: unknown) => {
    const r = await fetch(base + path, {
      method,
      headers: { "x-forwarded-for": ip, ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = r.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0]!;
    return { status: r.status, json: (await r.json().catch(() => null)) as any };
  };
}

const tokenOf = (link: string) => {
  assert.match(link, /^https:\/\/turniere\.example\.org\/konto#t=/, "token travels in the fragment, never in the path");
  return link.split("#t=")[1]!;
};

test("invitation, reset, cooldown, visibility", { skip: !enabled }, async () => {
  const admin = client();
  assert.equal((await admin("POST", "/api/setup", { name: "Admin Eins", email: "admin@example.org", password: PW })).status, 200);

  // Admin invites a manager; the link comes back because no mail is set up.
  const inv = await admin("POST", "/api/users", { name: "Mia Manager", email: "mia@example.org", globalRole: "manager", password: PW });
  assert.equal(inv.status, 201);
  assert.equal(inv.json.mailed, false);
  const miaToken = tokenOf(inv.json.link);

  // Not active yet: sign-in fails, even with the dummy-hash password of the timing equaliser.
  const mia = client();
  assert.equal((await mia("POST", "/api/login", { email: "mia@example.org", password: "timing-equaliser" })).status, 401);

  const check = await mia("POST", "/api/token/check", { token: miaToken });
  assert.deepEqual([check.json.kind, check.json.name], ["invite", "Mia Manager"]);
  assert.equal((await mia("POST", "/api/token/use", { token: miaToken, password: "short" })).status, 400);
  assert.equal((await mia("POST", "/api/token/use", { token: miaToken, password: PW })).status, 200);
  assert.equal((await mia("GET", "/api/me")).json.name, "Mia Manager");
  assert.equal((await client()("POST", "/api/token/use", { token: miaToken, password: PW })).status, 404, "a link works once");

  // The manager invites a user, may not invite an admin, and sees only what she invited.
  assert.equal((await mia("POST", "/api/users", { name: "Ada", email: "ada@example.org", globalRole: "admin" })).status, 403);
  const uli = await mia("POST", "/api/users", { name: "Uli User", email: "uli@example.org" });
  assert.equal(uli.status, 201);
  assert.equal((await mia("POST", "/api/users", { name: "Uli", email: "ULI@example.org" })).status, 409);
  const seen = (await mia("GET", "/api/users")).json.map((u: { email: string }) => u.email).sort();
  assert.deepEqual(seen, ["mia@example.org", "uli@example.org"]);
  assert.equal((await admin("GET", "/api/users")).json.length, 3);
  assert.ok(!JSON.stringify((await admin("GET", "/api/users")).json).includes("passwordHash"));

  // A manager gets no reset link (she could take over the account with it).
  const miaId = inv.json.user.id;
  assert.equal((await mia("POST", `/api/users/${miaId}/reset`)).status, 403);

  // Cooldown: after five wrong passwords even the right one is refused for a while.
  const guess = client();
  for (let i = 0; i < 5; i++) assert.equal((await guess("POST", "/api/login", { email: "mia@example.org", password: `wrong-${i}-xxxxxxxx` })).status, 401);
  assert.equal((await guess("POST", "/api/login", { email: "mia@example.org", password: PW })).status, 401);

  // An admin's reset lifts the cooldown, ends Mia's sessions and signs her in with the new password.
  const reset = await admin("POST", `/api/users/${miaId}/reset`, { password: PW });
  assert.equal(reset.status, 200);
  const NEW = "another-long-test-passphrase";
  assert.equal((await guess("POST", "/api/token/use", { token: tokenOf(reset.json.link), password: NEW })).status, 200);
  assert.equal((await mia("GET", "/api/me")).status, 401, "old session ended");
  assert.equal((await client()("POST", "/api/login", { email: "mia@example.org", password: NEW })).status, 200);

  // Password change: wrong current password refused; the right one keeps this session only.
  const mia2 = client();
  await mia2("POST", "/api/login", { email: "mia@example.org", password: NEW });
  assert.equal((await mia2("POST", "/api/me/password", { current: "nope-nope-nope", next: PW })).status, 403);
  assert.equal((await mia2("POST", "/api/me/password", { current: NEW, next: PW })).status, 200);
  assert.equal((await mia2("GET", "/api/me")).status, 200);
  assert.equal((await guess("GET", "/api/me")).status, 401);

  // Forgot-password answers the same for known and unknown addresses.
  const a1 = await client()("POST", "/api/password/forgot", { email: "mia@example.org" });
  const a2 = await client()("POST", "/api/password/forgot", { email: "nobody@example.org" });
  assert.deepEqual(a1.json, a2.json);

  // Locking ends the sessions at once; an admin cannot lock himself.
  assert.equal((await admin("PUT", `/api/users/${miaId}`, { locked: true, password: PW })).status, 200);
  assert.equal((await mia2("GET", "/api/me")).status, 401);
  const adminId = (await admin("GET", "/api/me")).json.id;
  assert.equal((await admin("PUT", `/api/users/${adminId}`, { locked: true, password: PW })).status, 409);
});

// Security review 2026-12-17: code running in an admin's session must not hand out rights with it.
// Changes to other accounts, and invitations with more than user rights, need the admin's password.
test("rights for others only with the password", { skip: !enabled }, async () => {
  const admin = client();
  assert.equal((await admin("POST", "/api/login", { email: "admin@example.org", password: PW })).status, 200);
  const inv = await admin("POST", "/api/users", { name: "Pia Probe", email: "pia@example.org" });
  assert.equal(inv.status, 201, "a plain user needs no password");
  const id = inv.json.user.id;
  assert.equal((await client()("POST", "/api/token/use", { token: tokenOf(inv.json.link), password: PW })).status, 200);
  const actions: [string, string, object][] = [
    ["PUT", `/api/users/${id}`, { globalRole: "admin" }],
    ["PUT", `/api/users/${id}`, { locked: true }],
    ["POST", `/api/users/${id}/reset`, {}],
    ["DELETE", `/api/users/${id}/totp`, {}],
    ["POST", "/api/users", { name: "Max", email: "max@example.org", globalRole: "admin" }],
    ["POST", "/api/users", { name: "Max", email: "max@example.org", globalRole: "manager" }],
  ];
  for (const [method, path, body] of actions) {
    const r = await admin(method, path, body);
    assert.deepEqual([r.status, r.json.error], [403, "Please confirm with your password"], `${method} ${path}`);
  }
  assert.equal((await admin("PUT", `/api/users/${id}`, { globalRole: "admin", password: "wrong-wrong-wrong" })).json.error, "The current password is wrong");
  const listed = async () => (await admin("GET", "/api/users")).json.find((u: { id: string }) => u.id === id);
  assert.deepEqual([(await listed()).globalRole, (await listed()).locked], ["user", false], "nothing changed");
  assert.equal((await admin("PUT", `/api/users/${id}`, { globalRole: "manager", password: PW })).status, 200);
  assert.equal((await listed()).globalRole, "manager");
  assert.equal((await admin("POST", "/api/login", { email: "admin@example.org", password: PW })).status, 200, "the admin is not locked out");
});

test("two-factor sign-in, and notices about changes to the account", { skip: !enabled }, async () => {
  const admin = client();
  await admin("POST", "/api/login", { email: "admin@example.org", password: PW });
  const inv = await admin("POST", "/api/users", { name: "Tom Muster", email: "tom@example.org" });
  const id = inv.json.user.id;
  const tom = client();
  await tom("POST", "/api/token/use", { token: tokenOf(inv.json.link), password: PW });
  const now = () => Math.floor(Date.now() / 30_000);

  // Setting up needs the password and a first code.
  assert.equal((await tom("POST", "/api/me/totp", { password: "wrong-wrong-wrong" })).status, 403);
  const { secret } = (await tom("POST", "/api/me/totp", { password: PW })).json;
  assert.equal((await client()("POST", "/api/login", { email: "tom@example.org", password: PW })).json.needsCode, undefined, "not on before it is confirmed");
  assert.equal((await tom("POST", "/api/me/totp/confirm", { code: "000" })).status, 400);
  const first = totpCode(secret, now() - 1);
  assert.equal((await tom("POST", "/api/me/totp/confirm", { code: first })).status, 200);

  // The password alone opens nothing; a code works once.
  const login = (code?: string, c = client()) => c("POST", "/api/login", { email: "tom@example.org", password: PW, ...(code ? { code } : {}) });
  const half = client();
  assert.deepEqual((await login(undefined, half)).json, { needsCode: true });
  assert.equal((await half("GET", "/api/me")).status, 401);
  assert.equal((await login(first)).status, 401, "used already");
  const code = totpCode(secret, now());
  const both = await Promise.all([login(code), login(code)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 401], "the same code twice at once");

  // A reset link does not get around it, and no answer carries the secret or somebody's notices.
  const reset = await admin("POST", `/api/users/${id}/reset`, { password: PW });
  const other = client();
  assert.deepEqual((await other("POST", "/api/token/use", { token: tokenOf(reset.json.link), password: PW })).json, { needsLogin: true });
  assert.equal((await other("GET", "/api/me")).status, 401);
  const list = JSON.stringify((await admin("GET", "/api/users")).json);
  assert.ok(!list.includes(secret) && !list.includes("notices"));

  // Wrong codes count like wrong passwords: then even the right password and code are refused.
  for (let i = 0; i < 5; i++) await login("000000");
  assert.equal((await login()).status, 401);

  // Only an admin switches it off for somebody else.
  assert.equal((await admin("DELETE", `/api/users/${(await admin("GET", "/api/me")).json.id}/totp`, { password: PW })).status, 409);
  assert.equal((await admin("DELETE", `/api/users/${id}/totp`, { password: PW })).json.totp, false);
  assert.equal((await admin("PUT", `/api/users/${id}`, { globalRole: "manager", password: PW })).status, 200);
  const again = await admin("POST", `/api/users/${id}/reset`, { password: PW });
  const me = (await tom("POST", "/api/token/use", { token: tokenOf(again.json.link), password: PW })).json;
  assert.deepEqual(me.notices.map((n: { kind: string; own: boolean }) => `${n.kind}${n.own ? "*" : ""}`), ["password", "reset", "role", "totpOff", "password", "reset", "totpOn*"]);
  await tom("POST", "/api/me/notices/seen", {});
  assert.ok((await tom("GET", "/api/me")).json.notices.every((n: { seen?: boolean }) => n.seen));
  assert.ok(!JSON.stringify((await tom("GET", "/api/me")).json).includes(secret));

  // The look belongs to the account; nothing else gets in this way.
  const own = { id: "own-1", name: "Nacht", bg: "#000000", text: "#ffffff", accent: "#00ff00" };
  assert.equal((await tom("PUT", "/api/me/look", { theme: "own-1", fontSize: "large", language: "fr", themes: [own], globalRole: "admin" })).status, 200);
  const saved = (await tom("GET", "/api/me")).json;
  assert.deepEqual([saved.globalRole, saved.look], ["manager", { theme: "own-1", fontSize: "large", spacing: "normal", width: "normal", language: "fr", themes: [own] }]);
  assert.equal((await admin("GET", "/api/me")).json.look, undefined);
  assert.equal((await client()("PUT", "/api/me/look", {})).status, 401);

  // Off again by oneself: password and code.
  const second = (await tom("POST", "/api/me/totp", { password: PW })).json.secret;
  await tom("POST", "/api/me/totp/confirm", { code: totpCode(second, now() - 1) });
  assert.equal((await tom("POST", "/api/me/totp", { password: PW })).status, 409, "a new key only after switching it off");
  assert.equal((await tom("POST", "/api/me/totp/off", { password: PW, code: "123" })).status, 403);
  assert.equal((await tom("POST", "/api/me/totp/off", { password: PW, code: totpCode(second, now()) })).status, 200);
  assert.equal((await tom("GET", "/api/me")).json.totp, false);
});

test("own name and address, staying signed in, common passwords, headers", { skip: !enabled }, async () => {
  const admin = client();
  assert.equal((await admin("POST", "/api/login", { email: "admin@example.org", password: PW })).status, 200);
  const invited = (await admin("POST", "/api/users", { email: "old@example.org", name: "Kim Beispiel" })).json;
  const token = tokenOf(invited.link);
  const kim = client();
  assert.match((await kim("POST", "/api/token/use", { token, password: "ganz-langes-passwort-hier" })).json.error, /common/);
  assert.match((await kim("POST", "/api/token/use", { token, password: "das-ist-ein-beispiel-satz" })).json.error, /name/);
  assert.equal((await kim("POST", "/api/token/use", { token, password: PW })).status, 200);

  assert.equal((await kim("PUT", "/api/me", { name: "Kim Neu" })).json.name, "Kim Neu");
  assert.equal((await kim("PUT", "/api/me", { email: "new@example.org" })).status, 403, "not without the password");
  assert.equal((await kim("PUT", "/api/me", { email: "admin@example.org", password: PW })).status, 409, "taken");
  const me = (await kim("PUT", "/api/me", { email: "new@example.org", password: PW })).json;
  assert.equal(me.email, "new@example.org");
  assert.ok((await kim("GET", "/api/me")).json.notices.some((n: { kind: string }) => n.kind === "email"));

  const login = (body: object) => fetch(`${base}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const session = (r: Response) => r.headers.getSetCookie().find((c) => c.startsWith("tt_session=")) ?? "";
  const short = await login({ email: "new@example.org", password: PW });
  assert.equal(short.status, 200);
  assert.doesNotMatch(session(short), /max-age/i);
  assert.equal(short.headers.get("x-frame-options"), "DENY");
  assert.match(session(await login({ email: "new@example.org", password: PW, keep: "on" })), /max-age/i);
});

// Security review 2026-12-17: the counter only grew. A stranger with nothing but the e-mail address could
// keep an account in its cooldown for good - one wrong try every 30 minutes - and even the right password
// was refused, also when confirming an action in a session that was signed in long before.
test("strangers cannot lock a person out", { skip: !enabled }, async () => {
  const admin = client();
  assert.equal((await admin("POST", "/api/login", { email: "admin@example.org", password: PW })).status, 200);
  const inv = await admin("POST", "/api/users", { name: "Lea Lang", email: "lea@example.org" });
  assert.equal((await client()("POST", "/api/token/use", { token: tokenOf(inv.json.link), password: PW })).status, 200);
  const signIn = async (password: string, device?: string) => {
    const r = await fetch(`${base}/api/login`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": `10.1.0.${++clients}`, ...(device ? { cookie: device } : {}) },
      body: JSON.stringify({ email: "lea@example.org", password }),
    });
    const cookies = r.headers.getSetCookie();
    const pick = (name: string) => cookies.find((c) => c.startsWith(`${name}=`));
    return { status: r.status, device: pick("tt_device")?.split(";")[0], deviceCookie: pick("tt_device"), session: pick("tt_session")?.split(";")[0] };
  };
  const stranger = async () => {
    for (let i = 0; i < 6; i++) assert.equal((await signIn(`wrong-${i}-xxxxxxxx`)).status, 401);
  };

  const first = await signIn(PW);
  assert.equal(first.status, 200);
  assert.ok(first.device, "the device is remembered");
  assert.match(first.deviceCookie!, /HttpOnly/i);
  assert.match(first.deviceCookie!, /Path=\/api\/login/i, "only sent when signing in");

  await stranger();
  assert.equal((await signIn(PW)).status, 401, "a stranger's device waits");
  assert.equal((await signIn(PW, first.device)).status, 200, "Lea's own device does not");

  // Signed in already: the cooldown strangers caused does not stop her from confirming an action.
  await stranger();
  const asLea = (path: string, body: object) =>
    fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json", cookie: first.session! }, body: JSON.stringify(body) }).then((r) => r.status);
  assert.equal(await asLea("/api/me/totp", { password: PW }), 200);
  // Her own wrong tries count in the session: after five it ends.
  for (let i = 0; i < 5; i++) assert.equal(await asLea("/api/me/totp", { password: `wrong-${i}-xxxxxxxx` }), 403);
  const me = await fetch(`${base}/api/me`, { headers: { cookie: first.session! } });
  assert.equal(me.status, 401, "five wrong passwords end the session");

  // Wrong passwords on her device count there; after five it is a stranger's device again.
  for (let i = 0; i < 5; i++) assert.equal((await signIn(`wrong-d${i}-xxxxxxx`, first.device)).status, 401);
  assert.equal((await signIn(PW, first.device)).status, 401, "forgotten after five wrong tries");

  const list = JSON.stringify((await admin("GET", "/api/users")).json);
  assert.ok(!list.includes("devices") && !list.includes(first.device!.split("=")[1]!), "nothing about devices leaves the server");
});
