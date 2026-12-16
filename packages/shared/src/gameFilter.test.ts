import assert from "node:assert/strict";
import { test } from "node:test";
import { filterGames, type GameFilter } from "./gameFilter.ts";

const teams = [{ _id: "a", group: "A" }, { _id: "b", group: "A" }, { _id: "c", group: "B" }, { _id: "d", group: "B" }] as const;
const games = [
  { _id: "1", teamA: "a", teamB: "b" },
  { _id: "2", teamA: "c", teamB: "d", field: 2 },
  { _id: "3", teamA: "b", teamB: "a", field: 2 },
  { _id: "F", teamA: "a", teamB: "", field: 1, final: { key: "F", a: { place: 1, group: "A" as const }, b: { place: 1, group: "B" as const } } },
];
const results = new Map([["1", {}], ["2", { live: true }]]);
const shown = (f: GameFilter) => filterGames(games, f, teams, results).map((g) => g._id).join("");

test("games by team, group, field and what is still open", () => {
  assert.equal(shown({}), "123F");
  assert.equal(shown({ team: "a" }), "13F", "a final game as soon as the team is known");
  assert.equal(shown({ team: "d" }), "2");
  assert.equal(shown({ group: "A" }), "13", "the final belongs to no group");
  assert.equal(shown({ group: "finals" }), "F");
  assert.equal(shown({ field: 1 }), "1F", "no field stored means field 1");
  assert.equal(shown({ open: true }), "23F", "a running game is still open");
  assert.equal(shown({ team: "a", field: 2, open: true }), "3");
  assert.equal(shown({ team: "a", group: "B" }), "");
});
