import { test } from "node:test";
import assert from "node:assert/strict";
import { can, validateFunctionSource, PERMISSIONS } from "./permissions.ts";

test("can() follows the decisions of 2026-12-15", () => {
  assert.equal(can(["lead"], "confirmation", "create"), true, "only the lead confirms");
  assert.equal(can(["protocol"], "confirmation", "create"), false);
  assert.equal(can(["protocol"], "result", "update"), true, "protocol writes the result");
  assert.equal(can(["recorder"], "result", "update"), true, "recorder may correct a result");
  assert.equal(can(["recorder"], "result", "delete"), false);
  assert.equal(can(["reader"], "team", "create"), false);
  assert.equal(can(["lead"], "event", "update"), false, "events are immutable for everyone");
  assert.equal(can(["unknown"], "team", "create"), false);
});

test("validate function is valid ES5 source and embeds the table", () => {
  const src = validateFunctionSource();
  const fn = new Function(`return ${src}`)();
  const sec = { torball: { tournamentId: "abc", locked: false } };
  const ctx = (roles: string[]) => ({ name: "x", roles });
  assert.doesNotThrow(() => fn({ docType: "team", tournamentId: "abc" }, null, ctx(["t_abc_lead"]), sec));
  assert.throws(() => fn({ docType: "team", tournamentId: "abc" }, null, ctx(["t_abc_protocol"]), sec));
  assert.throws(() => fn({ docType: "team", tournamentId: "abc" }, null, ctx(["t_other_lead"]), sec), "role of another tournament");
  assert.throws(() => fn({ docType: "user", tournamentId: "abc" }, null, ctx(["t_abc_lead"]), sec), "foreign type");
  assert.throws(() => fn({ docType: "team", tournamentId: "x" }, null, ctx(["t_abc_lead"]), sec), "foreign tournament");
  const locked = { torball: { tournamentId: "abc", locked: true, checkedOutBy: "inst" } };
  assert.throws(() => fn({ docType: "team", tournamentId: "abc" }, null, ctx(["t_abc_lead"]), locked), "locked");
  assert.doesNotThrow(() => fn({ docType: "team", tournamentId: "abc" }, null, { name: "inst", roles: [] }, locked));
  assert.throws(() => fn({ docType: "user", tournamentId: "abc" }, null, { name: "inst", roles: [] }, locked), "installation is checked too");
  const result = (final?: boolean) => ({ docType: "result", tournamentId: "abc", a: 1, ...(final ? { final } : {}) });
  const as = (role: string) => ctx([`t_abc_${role}`]);
  assert.doesNotThrow(() => fn(result(), result(), as("recorder"), sec));
  assert.throws(() => fn(result(), result(true), as("recorder"), sec), "a final result belongs to the lead");
  assert.throws(() => fn(result(), result(true), as("protocol"), sec));
  assert.throws(() => fn(result(true), result(), as("recorder"), sec), "a recorder does not finalise");
  assert.doesNotThrow(() => fn(result(true), result(), as("protocol"), sec));
  assert.doesNotThrow(() => fn(result(), result(true), as("lead"), sec));
  assert.ok(src.includes(JSON.stringify(PERMISSIONS)));
});
