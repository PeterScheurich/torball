import { test } from "node:test";
import assert from "node:assert/strict";
import { onlyTournamentDocs } from "./hallSync.ts";

test("what the central server sends cannot bring design documents into the hall", () => {
  const body = JSON.stringify({
    new_edits: false,
    docs: [
      { _id: "team:a", _rev: "1-a", docType: "team" },
      { _id: "_design/torball", _rev: "9-x", docType: "team", validate_doc_update: "function(){}" },
      { _id: "_local/x", docType: "team" },
      { docType: "team" },
      null,
    ],
  });
  const out = JSON.parse(onlyTournamentDocs(body));
  assert.deepEqual(out.docs.map((d: { _id: string }) => d._id), ["team:a"]);
  assert.equal(out.new_edits, false);
});
