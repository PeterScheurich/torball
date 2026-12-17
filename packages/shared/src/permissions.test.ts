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
  const team = (tournamentId = "abc") => ({ _id: "team:1", docType: "team", tournamentId });
  assert.doesNotThrow(() => fn(team(), null, ctx(["t_abc_lead"]), sec));
  assert.throws(() => fn(team(), null, ctx(["t_abc_protocol"]), sec));
  assert.throws(() => fn(team(), null, ctx(["t_other_lead"]), sec), "role of another tournament");
  assert.throws(() => fn({ _id: "user:1", docType: "user", tournamentId: "abc" }, null, ctx(["t_abc_lead"]), sec), "foreign type");
  assert.throws(() => fn(team("x"), null, ctx(["t_abc_lead"]), sec), "foreign tournament");
  const locked = { torball: { tournamentId: "abc", locked: true, checkedOutBy: "inst" } };
  assert.throws(() => fn(team(), null, ctx(["t_abc_lead"]), locked), "locked");
  assert.doesNotThrow(() => fn(team(), null, { name: "inst", roles: [] }, locked));
  assert.throws(() => fn({ _id: "user:1", docType: "user", tournamentId: "abc" }, null, { name: "inst", roles: [] }, locked), "installation is checked too");
  const result = (final?: boolean) => ({ _id: "result:1", docType: "result", tournamentId: "abc", a: 1, ...(final ? { final } : {}) });
  const as = (role: string) => ctx([`t_abc_${role}`]);
  assert.doesNotThrow(() => fn(result(), result(), as("recorder"), sec));
  assert.throws(() => fn(result(), result(true), as("recorder"), sec), "a final result belongs to the lead");
  assert.throws(() => fn(result(), result(true), as("protocol"), sec));
  assert.throws(() => fn(result(true), result(), as("recorder"), sec), "a recorder does not finalise");
  assert.doesNotThrow(() => fn(result(true), result(), as("protocol"), sec));
  assert.doesNotThrow(() => fn(result(), result(true), as("lead"), sec));
  assert.ok(src.includes(JSON.stringify(PERMISSIONS)));
});

// Security review 2026-12-17: the server and the public page read settings by their id. If the id did
// not have to match the type, a recorder (who may create results) could create "setting:public" as a
// result and make a tournament public behind the lead's back.
test("the id must match the document type, for every writer", () => {
  const fn = new Function(`return ${validateFunctionSource()}`)();
  const sec = { torball: { tournamentId: "abc", locked: false } };
  const as = (role: string) => ({ name: "x", roles: [`t_abc_${role}`] });
  const doc = (_id: string, docType: string) => ({ _id, docType, tournamentId: "abc" });
  const refused = { forbidden: /id does not match/ };
  assert.doesNotThrow(() => fn(doc("result:1", "result"), null, as("recorder"), sec));
  assert.throws(() => fn(doc("setting:public", "result"), null, as("recorder"), sec), refused);
  assert.throws(() => fn(doc("tournament", "result"), null, as("protocol"), sec), refused);
  assert.throws(() => fn(doc("team:1", "setting"), null, as("lead"), sec), refused);
  assert.throws(() => fn(doc("tournament:x", "tournament"), null, as("lead"), sec), refused);
  assert.doesNotThrow(() => fn(doc("tournament", "tournament"), null, as("lead"), sec));
  assert.doesNotThrow(() => fn(doc("setting:public", "setting"), null, as("lead"), sec));
  const locked = { torball: { tournamentId: "abc", locked: true, checkedOutBy: "inst" } };
  assert.throws(() => fn(doc("setting:public", "result"), null, { name: "inst", roles: [] }, locked), refused, "the installation too");
});

// Security review 2026-12-17: an attachment is served under the app's own address, a stored HTML page
// would run with the session of whoever opens the link. No tournament document has attachments.
test("attachments never pass", () => {
  const fn = new Function(`return ${validateFunctionSource()}`)();
  const sec = { torball: { tournamentId: "abc", locked: false } };
  const as = (role: string) => ({ name: "x", roles: [`t_abc_${role}`] });
  const page = { _attachments: { "a.html": { content_type: "text/html", data: "PGI+aGk8L2I+" } } };
  const refused = { forbidden: /attachments/ };
  assert.throws(() => fn({ _id: "result:1", docType: "result", tournamentId: "abc", ...page }, null, as("recorder"), sec), refused);
  assert.throws(() => fn({ _id: "team:1", docType: "team", tournamentId: "abc", ...page }, null, as("lead"), sec), refused);
});
