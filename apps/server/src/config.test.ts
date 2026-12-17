import { test } from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import { readConfig } from "./config.ts";

const BASE = { COUCH_URL: "http://127.0.0.1:5984", COUCH_ADMIN_USER: "admin", COUCH_ADMIN_PASSWORD: "x" };

/** The address the app sees for a request from `from` that claims to come from 203.0.113.9. */
async function seenIp(trustProxy: string[], from: string) {
  const app = Fastify({ trustProxy });
  app.get("/", async (req) => req.ip);
  const r = await app.inject({ url: "/", remoteAddress: from, headers: { "x-forwarded-for": "203.0.113.9" } });
  await app.close();
  return r.body;
}

test("without TRUST_PROXY every private network counts as proxy (works anywhere, but can be fooled)", async () => {
  const { trustProxy } = readConfig(BASE);
  assert.deepEqual(trustProxy, ["loopback", "linklocal", "uniquelocal"]);
  assert.equal(await seenIp(trustProxy, "127.0.0.1"), "203.0.113.9");
  assert.equal(await seenIp(trustProxy, "10.0.0.5"), "203.0.113.9", "any device in a private network may claim an address"); // geheimnis-pruefung: erlaubt (allgemeine Beispieladresse, kein echtes Netz)
  assert.equal(await seenIp(trustProxy, "198.51.100.7"), "198.51.100.7", "a public address never");
});

test("TRUST_PROXY names the reverse proxy, so each person keeps their own limits", async () => {
  const { trustProxy } = readConfig({ ...BASE, TRUST_PROXY: " 10.0.0.2 , 192.168.5.0/24" }); // geheimnis-pruefung: erlaubt (allgemeine Beispieladresse, kein echtes Netz)
  assert.deepEqual(trustProxy, ["loopback", "10.0.0.2", "192.168.5.0/24"]); // geheimnis-pruefung: erlaubt (allgemeine Beispieladresse, kein echtes Netz)
  assert.equal(await seenIp(trustProxy, "10.0.0.2"), "203.0.113.9"); // geheimnis-pruefung: erlaubt (allgemeine Beispieladresse, kein echtes Netz)
  assert.equal(await seenIp(trustProxy, "192.168.5.77"), "203.0.113.9"); // geheimnis-pruefung: erlaubt (allgemeine Beispieladresse, kein echtes Netz)
  assert.equal(await seenIp(trustProxy, "10.0.0.3"), "10.0.0.3"); // geheimnis-pruefung: erlaubt (allgemeine Beispieladresse, kein echtes Netz)
});

test("TRUST_PROXY refuses what would trust everybody or is no address", () => {
  for (const bad of ["true", "*", "0.0.0.0/0", "::/0", "proxy.example.org", "10.0.0.1/33"]) { // geheimnis-pruefung: erlaubt (allgemeine Beispieladresse, kein echtes Netz)
    assert.throws(() => readConfig({ ...BASE, TRUST_PROXY: bad }), /TRUST_PROXY/, bad);
  }
});

test("limits come from the .env, a wrong value keeps the default", () => {
  const { limits } = readConfig({ ...BASE, LIMIT_TOURNAMENTS: "5", LIMIT_HALLS: "zehn", LIMIT_TOURNAMENT_MB: "0" });
  assert.deepEqual([limits.tournamentsPerAccount, limits.hallsPerAccount, limits.tournamentBytes], [5, 10, 100 * 1024 * 1024]);
});
