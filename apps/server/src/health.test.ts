import { test } from "node:test";
import assert from "node:assert/strict";
import { asksAroundHealthData, withoutHealthData } from "./health.ts";

const player = { _id: "player:1", _rev: "1-a", docType: "player", lastName: "Kern", number: 4, classification: "B1", sighted: false };

test("the classification leaves no answer, wherever the player sits in it", () => {
  const answers = [
    player,
    [{ ok: player }],
    { rows: [{ id: "player:1", doc: player }] },
    { results: [{ id: "player:1", docs: [{ ok: player }] }] },
    { results: [{ id: "player:1", doc: player, changes: [{ rev: "1-a" }] }], last_seq: "1" },
  ];
  for (const a of answers) {
    const text = JSON.stringify(withoutHealthData(a));
    assert.doesNotMatch(text, /classification|B1/, text);
    assert.match(text, /Kern/);
  }
});

test("other documents and fields stay as they are", () => {
  const team = { _id: "team:1", docType: "team", classification: "kept, not a player" };
  assert.deepEqual(withoutHealthData(team), team);
  assert.equal(withoutHealthData(null), null);
});

test("asking around the documents is refused, plain replication is not", () => {
  assert.equal(asksAroundHealthData("filter=_selector"), true);
  assert.equal(asksAroundHealthData("filter=_view&view=x/y"), true);
  assert.equal(asksAroundHealthData("feed=continuous"), true);
  assert.equal(asksAroundHealthData("feed=eventsource"), true);
  assert.equal(asksAroundHealthData("style=all_docs&feed=longpoll&heartbeat=10000&since=0&limit=100"), false);
  assert.equal(asksAroundHealthData("filter=_doc_ids"), false);
  assert.equal(asksAroundHealthData(""), false);
});
