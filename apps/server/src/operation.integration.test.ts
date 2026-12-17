// What whoever runs the server needs: settings, mail (against a small mail server in this test),
// backup and putting it back, emergency access. Test CouchDB, prefixes tttest_o_ and tttest_p_.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:net";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import type { FastifyInstance } from "fastify";
import { readConfig, type Config } from "./config.ts";
import { connectCouch, type Couch } from "./couch.ts";
import { createStore, type Store, type UserDoc } from "./store.ts";
import { buildApp } from "./app.ts";
import { checkBackup, restoreBackup, writeBackup } from "./backup.ts";
import { emergencyAccess } from "./emergency.ts";
import { totpCode } from "./totp.ts";

const enabled = !!process.env.COUCH_URL && process.env.DB_PREFIX === "tttest_";
const PW = "a-long-enough-test-passphrase";
const MAIL_PW = "invented-mail-test-value";
const OURS = /^tttest_[op]_/;
let couch: Couch, store: Store, cfg: Config, app: FastifyInstance, base: string, folder: string;
let smtp: Server, smtpPort: number;
const mails: string[] = [];

async function cleanup() {
  for (const d of (await couch.request<string[]>("GET", "/_all_dbs")).filter((x) => OURS.test(x))) await couch.request("DELETE", `/${d}`);
}

/** Just enough of a mail server: signs in only with MAIL_PW and keeps what it gets. */
function mailServer() {
  return createServer((s) => {
    let data: string | null = null;
    let rest = "";
    s.on("error", () => {});
    s.write("220 test\r\n");
    s.on("data", (chunk) => {
      rest += chunk.toString("utf8");
      for (let i = rest.indexOf("\r\n"); i >= 0; i = rest.indexOf("\r\n")) {
        const line = rest.slice(0, i);
        rest = rest.slice(i + 2);
        if (data !== null) {
          if (line === ".") {
            mails.push(data);
            data = null;
            s.write("250 ok\r\n");
          } else data += line + "\n";
        } else if (/^EHLO/i.test(line)) s.write("250-test\r\n250 AUTH PLAIN\r\n");
        else if (/^AUTH PLAIN/i.test(line)) s.write(Buffer.from(line.split(" ")[2]!, "base64").toString().endsWith(`\0${MAIL_PW}`) ? "235 ok\r\n" : "535 no\r\n");
        else if (/^DATA/i.test(line)) {
          data = "";
          s.write("354 go\r\n");
        } else if (/^QUIT/i.test(line)) s.end("221 bye\r\n");
        else s.write("250 ok\r\n");
      }
    });
  });
}
const portOf = (s: { address(): unknown }) => (s.address() as { port: number }).port;

before(async () => {
  if (!enabled) return;
  cfg = { ...readConfig(), dbPrefix: "tttest_o_", publicUrl: undefined, setupCode: undefined };
  couch = await connectCouch(cfg);
  await cleanup();
  store = createStore(couch, cfg.dbPrefix);
  await store.init();
  app = await buildApp(cfg, couch, store);
  await app.listen({ port: 0, host: "127.0.0.1" });
  base = `http://127.0.0.1:${portOf(app.server)}`;
  smtp = mailServer();
  await new Promise<void>((done) => smtp.listen(0, "127.0.0.1", done));
  smtpPort = portOf(smtp);
  folder = mkdtempSync(join(tmpdir(), "tt-backup-"));
});
after(async () => {
  if (!enabled) return;
  await app.close();
  smtp.close();
  await cleanup();
  rmSync(folder, { recursive: true, force: true });
});

let clients = 0;
function client() {
  let cookie = "";
  const ip = `10.0.1.${++clients}`;
  const raw = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const r = await fetch(base + path, {
      method,
      headers: { "x-forwarded-for": ip, ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = r.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0]!;
    return r;
  };
  const call = async (...args: Parameters<typeof raw>) => {
    const r = await raw(...args);
    return { status: r.status, json: (await r.json().catch(() => null)) as any };
  };
  return { raw, call };
}

const decoded = (mail: string) => mail.replace(/=\n/g, "").replace(/=3D/g, "=");

test("settings, mail, backup and emergency access", { skip: !enabled }, async (t) => {
  const admin = client();
  const guest = client();
  await admin.call("POST", "/api/setup", { name: "Admin", email: "admin@example.org", password: PW });
  const manager = client();
  const invited = await admin.call("POST", "/api/users", { name: "Mia", email: "mia@example.org", globalRole: "manager", password: PW });
  await manager.call("POST", "/api/token/use", { token: invited.json.link.split("#t=")[1], password: PW });
  const put = (body: unknown) => admin.call("PUT", "/api/settings", body);

  await t.test("only an admin sees and changes the settings", async () => {
    for (const [who, status] of [[guest, 401], [manager, 403]] as const) {
      assert.equal((await who.call("GET", "/api/settings")).status, status);
      assert.equal((await who.call("PUT", "/api/settings", { operatorName: "X" })).status, status);
      assert.equal((await who.call("POST", "/api/settings/mail-test", {})).status, status);
      assert.equal((await who.call("POST", "/api/settings/backup", { password: PW })).status, status);
    }
    assert.equal((await guest.call("GET", "/api/operator")).json.name, undefined, "no name in a new installation");
    await put({ operatorName: "Verein X", operatorAddress: "Weg 1\n12345 Ort", logDays: 14 });
    const shown = (await guest.call("GET", "/api/operator")).json;
    assert.deepEqual([shown.name, shown.address, shown.logDays, shown.checked], ["Verein X", ["Weg 1", "12345 Ort"], 14, false]);
  });

  await t.test("mail is switched on only when complete, and the password never comes back", async () => {
    assert.equal((await put({ mailOn: true })).status, 409);
    await put({ mailHost: "127.0.0.1", mailPort: smtpPort, mailSecurity: "none", mailFrom: "app@example.org", mailUser: "app", mailPassword: "wrong" });
    assert.equal((await put({ mailOn: true })).status, 409, "the address of the app is missing");
    await put({ publicUrl: "https://turniere.example.org" });
    const refused = await admin.call("POST", "/api/settings/mail-test", {});
    assert.deepEqual([refused.status, refused.json.error], [409, "The mail server refused the sign-in"]);
    const saved = await put({ mailPassword: MAIL_PW, mailOn: true });
    assert.equal(saved.status, 200);
    assert.equal(saved.json.mailPasswordSet, true);
    assert.ok(!JSON.stringify([saved.json, (await admin.call("GET", "/api/settings")).json]).includes(MAIL_PW));
    assert.equal((await put({ mailHost: null })).status, 409, "switched on it stays complete");
  });

  await t.test("test mail, invitation and reset arrive", async () => {
    assert.equal((await admin.call("POST", "/api/settings/mail-test", {})).status, 200);
    assert.match(mails.at(-1)!, /^To: admin@example\.org$/m);
    const r = await admin.call("POST", "/api/users", { name: "Uwe", email: "uwe@example.org" });
    assert.deepEqual([r.json.mailed, r.json.link], [true, undefined]);
    assert.match(decoded(mails.at(-1)!), /https:\/\/turniere\.example\.org\/konto#t=/);
    // A forged address in the request must not get into the link.
    const before = mails.length;
    await guest.call("POST", "/api/password/forgot", { email: "mia@example.org" }, { "x-forwarded-host": "evil.example.com" });
    // The mail goes out after the answer (see the next test).
    for (let i = 0; i < 50 && mails.length === before; i++) await new Promise((r) => setTimeout(r, 100));
    assert.match(decoded(mails.at(-1)!), /https:\/\/turniere\.example\.org\/konto#t=/);
    assert.ok(!mails.at(-1)!.includes("evil"));
    await put({ mailOn: false });
    const count = mails.length;
    assert.ok((await admin.call("POST", "/api/users", { name: "Eva", email: "eva@example.org" })).json.link);
    assert.equal(mails.length, count, "switched off nothing is sent");
  });

  // Security review 2026-12-17: the answer waited for the mail server only when the address had an
  // account - a slow mail server told everybody which addresses are registered.
  await t.test("forgot password answers before the mail server does", async () => {
    const silent = createServer(() => {}); // accepts, never greets
    await new Promise<void>((done) => silent.listen(0, "127.0.0.1", done));
    try {
      await put({ mailPort: portOf(silent), mailPassword: MAIL_PW, mailOn: true });
      for (const email of ["mia@example.org", "nobody@example.org"]) {
        const start = Date.now();
        const r = await guest.call("POST", "/api/password/forgot", { email });
        assert.equal(r.status, 200);
        assert.ok(Date.now() - start < 2000, `${email}: ${Date.now() - start} ms`);
      }
    } finally {
      await put({ mailPort: smtpPort, mailPassword: MAIL_PW, mailOn: false });
      silent.close();
    }
  });

  const waitForMail = async (count: number) => {
    for (let i = 0; i < 50 && mails.length <= count; i++) await new Promise((r) => setTimeout(r, 100));
    return mails.at(-1)!;
  };

  // Security review 2026-12-17: a new address took effect at once. A typo, or an address that is not
  // the person's own, locked them out of every later mail (new password!) without anyone noticing.
  await t.test("with mail, a new address counts only once its owner confirms it", async () => {
    await put({ mailOn: true });
    const count = mails.length;
    const asked = await manager.call("PUT", "/api/me", { email: "mia.neu@example.org", password: PW });
    assert.equal(asked.status, 200);
    assert.deepEqual([asked.json.email, asked.json.emailPending], ["mia@example.org", "mia.neu@example.org"]);
    const mail = decoded(await waitForMail(count));
    assert.match(mail, /^To: mia\.neu@example\.org$/m);
    const token = mail.match(/#t=([\w-]+)/)![1]!;

    assert.equal((await guest.call("POST", "/api/token/use", { token, password: "ein-ganz-neues-passwort-hier" })).status, 404, "never a password");
    assert.deepEqual((await guest.call("POST", "/api/token/check", { token })).json, { kind: "email", name: "Mia", email: "mia.neu@example.org" });
    assert.equal((await manager.call("GET", "/api/me")).json.email, "mia@example.org", "nothing changed yet");

    const before = mails.length;
    assert.equal((await guest.call("POST", "/api/token/email", { token })).status, 200);
    assert.equal((await manager.call("GET", "/api/me")).json.email, "mia.neu@example.org");
    assert.match(await waitForMail(before), /^To: mia@example\.org$/m, "the old address hears of it");
    assert.equal((await guest.call("POST", "/api/token/email", { token })).status, 404, "once");
    await put({ mailOn: false });
    // Without mail there is nothing to confirm with: the address counts at once (and the later tests
    // find Mia where they expect her).
    const back = await manager.call("PUT", "/api/me", { email: "mia@example.org", password: PW });
    assert.deepEqual([back.json.email, back.json.emailPending], ["mia@example.org", undefined]);
  });

  // Security review 2026-12-17: the stored mail password went to whatever server was set next. Whoever
  // got hold of an admin session could point the app at their own server and read it there.
  await t.test("a different mail server needs the mail password again", async () => {
    for (const change of [{ mailHost: "other.example.org" }, { mailPort: 2525 }, { mailSecurity: "tls" }, { mailUser: "someone-else" }]) {
      await put({ mailHost: "127.0.0.1", mailPort: smtpPort, mailSecurity: "none", mailUser: "app", mailPassword: MAIL_PW });
      assert.equal((await admin.call("GET", "/api/settings")).json.mailPasswordSet, true);
      const r = await put(change);
      assert.equal(r.json.mailPasswordSet, false, JSON.stringify(change));
    }
    // Together with a new password it stays, and the same values change nothing.
    assert.equal((await put({ mailHost: "127.0.0.1", mailPassword: MAIL_PW })).json.mailPasswordSet, true);
    assert.equal((await put({ mailHost: "127.0.0.1", mailUser: "someone-else" })).json.mailPasswordSet, true);
    await put({ mailUser: "app", mailPassword: MAIL_PW });
  });

  const file = join(folder, "a.gz");
  let id = "";
  await t.test("a backup restores everything including the revision history", async () => {
    id = (await admin.call("POST", "/api/tournaments", { name: "Pokal", date: "2027-01-01" })).json.id;
    const db = `tttest_o_t_${id}`;
    const doc = (await couch.get(`/${db}/tournament`))!;
    await couch.request("PUT", `/${db}/tournament`, { ...doc, venue: "Halle" });
    await couch.request("PUT", `/${db}/gone`, { _id: "gone", docType: "x" });
    const gone = (await couch.get(`/${db}/gone`))!;
    await couch.request("DELETE", `/${db}/gone?rev=${gone._rev}`);
    const revs = async (prefix: string) => (await couch.get(`/${prefix}t_${id}/tournament?revs=true`))!._revisions;

    assert.equal((await admin.call("POST", "/api/settings/backup", { password: "wrong" })).status, 403);
    const download = await admin.raw("POST", "/api/settings/backup", { password: PW });
    assert.equal(download.status, 200);
    writeFileSync(file, Buffer.from(await download.arrayBuffer()));
    const info = await checkBackup(file);
    assert.equal(info.tournaments, 1);
    const text = gunzipSync(readFileSync(file)).toString();
    assert.ok(!text.includes('"session:') && !text.includes('"token:'), "no sessions, no open links");

    // Into an installation with another prefix.
    await restoreBackup(couch, "tttest_p_", file);
    assert.deepEqual(await revs("tttest_p_"), await revs("tttest_o_"));
    assert.deepEqual(await couch.request("GET", `/tttest_p_t_${id}/_security`), await couch.request("GET", `/${db}/_security`));
    assert.equal(await couch.get(`/tttest_p_t_${id}/gone`), null);
    const other = createStore(couch, "tttest_p_");
    await other.init();
    assert.equal((await other.userByEmail("mia@example.org"))?.name, "Mia");
    assert.equal((await other.tournamentIndex(id))?.name, "Pokal");

    // A second time over existing data, and written by the command.
    const again = join(folder, "b.gz");
    const written = await writeBackup(couch, "tttest_p_", again);
    assert.equal(written.docs, info.docs);
    await restoreBackup(couch, "tttest_p_", again);
    assert.equal((await other.userByEmail("mia@example.org"))?.name, "Mia");
    await assert.rejects(writeBackup(couch, "tttest_p_", again), "an existing file is never overwritten");
  });

  await t.test("a copy keeps the sign-ins and settings of this installation", async () => {
    const other = createStore(couch, "tttest_p_");
    const fromBackup = (await other.userByEmail("mia@example.org"))!;
    const admin = (await other.get<UserDoc>("user:first"))!;
    // The same person has another id here, and an account that is only here does not get in the way.
    await couch.request("DELETE", `/tttest_p_system/${fromBackup._id}?rev=${fromBackup._rev}`);
    await couch.request("PUT", "/tttest_p_system/user:here", { docType: "user", email: "mia@example.org", name: "M", globalRole: "user", passwordHash: "hash-here", totp: { secret: "S", lastStep: 1 }, createdAt: "x" });
    await couch.request("PUT", "/tttest_p_system/user:only-here", { docType: "user", email: "only@example.org", name: "O", globalRole: "user", passwordHash: "x", createdAt: "x" });
    const before = await couch.get("/tttest_p_system/settings:site");
    await couch.request("PUT", "/tttest_p_system/settings:site", { ...before, docType: "settings", value: { publicUrl: "https://demo.example.org" } });

    assert.deepEqual(await restoreBackup(couch, "tttest_p_", file, { asCopy: true }), { keptSignIns: 2 });
    const mia = (await other.userByEmail("mia@example.org"))!;
    assert.deepEqual([mia._id, mia.name, mia.passwordHash, mia.totp?.secret], [fromBackup._id, "Mia", "hash-here", "S"]);
    assert.equal((await other.get<UserDoc>("user:first"))?.passwordHash, admin.passwordHash);
    assert.equal(await other.userByEmail("only@example.org"), null);
    assert.deepEqual((await couch.get("/tttest_p_system/settings:site"))?.value, { publicUrl: "https://demo.example.org" });

    // Without it everything is as in the backup; into an empty installation the foreign settings do not come along.
    await restoreBackup(couch, "tttest_p_", file);
    assert.equal((await other.userByEmail("mia@example.org"))?.passwordHash, fromBackup.passwordHash);
    assert.notEqual((await couch.get("/tttest_p_system/settings:site"))?.value?.publicUrl, "https://demo.example.org");
    for (const d of (await couch.request<string[]>("GET", "/_all_dbs")).filter((x) => x.startsWith("tttest_p_"))) await couch.request("DELETE", `/${d}`);
    await restoreBackup(couch, "tttest_p_", file, { asCopy: true });
    assert.equal(await couch.get("/tttest_p_system/settings:site"), null);
    assert.equal((await other.userByEmail("mia@example.org"))?.passwordHash, fromBackup.passwordHash);
  });

  await t.test("a cut-off or foreign file changes nothing", async () => {
    const whole = gunzipSync(readFileSync(file)).toString();
    const bad = join(folder, "bad.gz");
    for (const content of [gzipSync(whole.split("\n").slice(0, -2).join("\n")), gzipSync('{"x":1}\n'), Buffer.from("no gzip"), readFileSync(file).subarray(0, 200)]) {
      writeFileSync(bad, content);
      await assert.rejects(restoreBackup(couch, "tttest_p_", bad));
      assert.equal((await couch.get("/tttest_p_system/user:first"))?.name, "Admin");
    }
  });

  await t.test("emergency access", async () => {
    const start = await admin.call("POST", "/api/me/totp", { password: PW });
    const secret: string = start.json.secret;
    assert.equal((await admin.call("POST", "/api/me/totp/confirm", { code: totpCode(secret, Math.floor(Date.now() / 30_000)) })).status, 200);

    assert.deepEqual(await emergencyAccess(store, cfg, { email: "mia@example.org" }), { problem: "none" }, "only for admins");
    const kept = await emergencyAccess(store, cfg, {});
    assert.ok("link" in kept && kept.totp === "on");
    const r = await emergencyAccess(store, cfg, { totpOff: true });
    assert.ok("link" in r && r.totp === "off");
    assert.match(r.link, /^https:\/\/turniere\.example\.org\/konto#t=/);
    const fresh = client();
    assert.equal((await fresh.call("POST", "/api/token/use", { token: kept.link.split("#t=")[1], password: PW + "2" })).status, 404, "a new link replaces the old one");
    assert.equal((await fresh.call("POST", "/api/token/use", { token: r.link.split("#t=")[1], password: PW + "2" })).status, 200);
    assert.equal((await fresh.call("GET", "/api/settings")).status, 200, "signed in as admin again");

    await store.updateUser("user:first", (u: UserDoc) => ({ ...u, locked: true }));
    assert.deepEqual(await emergencyAccess(store, cfg, { email: "ADMIN@example.org" }), { problem: "locked" });
  });
});
