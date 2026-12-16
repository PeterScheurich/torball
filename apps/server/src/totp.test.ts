import { test } from "node:test";
import assert from "node:assert/strict";
import { checkTotp, newTotpSecret, totpCode } from "./totp.ts";

// RFC 6238 appendix B, SHA-1 (the last six of the eight digits): "12345678901234567890" as Base32.
const SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // geheimnis-pruefung: erlaubt (Testwert aus dem RFC)

test("codes match the vectors of RFC 6238", () => {
  for (const [seconds, code] of [[59, "287082"], [1111111109, "081804"], [1234567890, "005924"], [20000000000, "353130"]] as const)
    assert.equal(totpCode(SECRET, Math.floor(seconds / 30)), code);
});

test("a code works once, a little early or late, and not later", () => {
  const now = 1111111109_000;
  const step = checkTotp(SECRET, "081 804", 0, now)!;
  assert.equal(step, Math.floor(now / 30_000));
  assert.equal(checkTotp(SECRET, "081804", step, now), null, "already used");
  assert.equal(checkTotp(SECRET, "081804", 0, now + 30_000), step);
  assert.equal(checkTotp(SECRET, "081804", 0, now + 90_000), null);
  assert.equal(checkTotp(SECRET, "81804", 0, now), null);
});

test("new keys are 32 characters and work", () => {
  const s = newTotpSecret();
  assert.match(s, /^[A-Z2-7]{32}$/);
  assert.notEqual(s, newTotpSecret());
  assert.notEqual(checkTotp(s, totpCode(s, 100), 0, 100 * 30_000), null);
});
