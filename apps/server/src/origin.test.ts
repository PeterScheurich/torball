import { test } from "node:test";
import assert from "node:assert/strict";
import { fromElsewhere } from "./origin.ts";

const own = { host: "turniere.example.org", known: [] as string[] };

test("reading is always fine, wherever it comes from", () => {
  for (const method of ["GET", "HEAD", "OPTIONS"]) assert.equal(fromElsewhere({ ...own, method, origin: "https://evil.example" }), false);
});

test("a change from the own page passes", () => {
  assert.equal(fromElsewhere({ ...own, method: "POST", origin: "https://turniere.example.org" }), false);
  assert.equal(fromElsewhere({ ...own, method: "PUT", site: "same-origin" }), false);
  // Behind a proxy the configured public address counts as well.
  assert.equal(fromElsewhere({ host: "127.0.0.1:3200", known: ["turniere.example.org"], method: "POST", origin: "https://turniere.example.org" }), false);
  // In the local network the address carries the port.
  assert.equal(fromElsewhere({ host: "192.168.1.5:3200", known: [], method: "POST", origin: "http://192.168.1.5:3200" }), false); // geheimnis-pruefung: erlaubt (allgemeine Beispieladresse, kein echtes Netz)
});

test("a change from another site is refused, a neighbour on the same domain included", () => {
  assert.equal(fromElsewhere({ ...own, method: "POST", origin: "https://evil.example" }), true);
  assert.equal(fromElsewhere({ ...own, method: "POST", origin: "https://example.org" }), true);
  assert.equal(fromElsewhere({ ...own, method: "DELETE", origin: "https://turniere.example.org:8443" }), true);
  assert.equal(fromElsewhere({ ...own, method: "POST", origin: "null" }), true);
  assert.equal(fromElsewhere({ ...own, method: "POST", origin: "not an address" }), true);
  assert.equal(fromElsewhere({ ...own, method: "POST", site: "same-site" }), true);
  assert.equal(fromElsewhere({ ...own, method: "POST", site: "cross-site" }), true);
});

test("programs without a browser send neither header and pass (a linked hall, scripts)", () => {
  assert.equal(fromElsewhere({ ...own, method: "POST" }), false);
  // Typed into the address bar or opened from a bookmark: the browser says "none".
  assert.equal(fromElsewhere({ ...own, method: "POST", site: "none" }), false);
});

test("behind HTTPS the cookies carry the prefixes the browser enforces", async () => {
  const { cookieName, useSecureCookies } = await import("./auth.ts");
  useSecureCookies(true);
  assert.equal(cookieName("tt_session"), "__Host-tt_session");
  assert.equal(cookieName("tt_device", false), "__Secure-tt_device");
  useSecureCookies(false);
  assert.equal(cookieName("tt_session"), "tt_session", "without HTTPS the browser would refuse the prefix");
});
