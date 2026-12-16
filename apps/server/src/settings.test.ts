import { test } from "node:test";
import assert from "node:assert/strict";
import { applyChange, mailComplete } from "./settings.ts";

test("only known fields with valid values are stored, an empty value clears", () => {
  assert.deepEqual(applyChange({ operatorName: "A" }, { operatorEmail: " a@example.org " }), { operatorName: "A", operatorEmail: "a@example.org" });
  assert.deepEqual(applyChange({ operatorName: "A", logDays: 14 }, { operatorName: "", logDays: null }), {});
  assert.deepEqual(applyChange({}, { operatorAddress: "Weg 1\r\n12345 Ort" }), { operatorAddress: "Weg 1\r\n12345 Ort" });
  for (const bad of [
    null,
    [],
    "x",
    { docType: "user" },
    { constructor: "x" },
    { operatorName: "a\nb" },
    { operatorEmail: "nobody" },
    { mailFrom: "a@example.org\r\nBcc: b@example.org" },
    { mailFrom: "X <a@example.org>" },
    { mailHost: "mail.example.org/x" },
    { mailPort: 70000 },
    { mailPort: "25" },
    { mailSecurity: "whatever" },
    { mailOn: "true" },
    { logDays: 0 },
    { publicUrl: "javascript:alert(1)" },
    { publicUrl: "https://example.org/app" },
    { publicUrl: "https://user:pw@example.org" }, // geheimnis-pruefung: erlaubt (erfundener Testwert)
  ])
    assert.equal(applyChange({}, bad), null, JSON.stringify(bad));
  assert.equal(applyChange({}, { publicUrl: "https://turniere.example.org/" })!.publicUrl, "https://turniere.example.org");
});

test("mail needs server, sender and address of the app", () => {
  const all = { mailHost: "mail.example.org", mailFrom: "a@example.org", publicUrl: "https://turniere.example.org" };
  assert.equal(mailComplete(all), true);
  for (const key of Object.keys(all)) assert.equal(mailComplete({ ...all, [key]: undefined }), false, key);
});
