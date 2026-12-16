import { test } from "node:test";
import assert from "node:assert/strict";
import { proposeReferees, refereeConflicts } from "./referees.ts";
import type { RefereeDoc, TeamDoc } from "./documents.ts";

const base = { tournamentId: "t" };
const teams = ["A", "B", "C", "D"].map((x) => ({ ...base, _id: x, docType: "team", name: x, clubName: `Club ${x}` }) as TeamDoc);
const ref = (id: string, rest: Partial<RefereeDoc> = {}) => ({ ...base, _id: id, docType: "referee", lastName: id, ...rest }) as RefereeDoc;
const game = (id: string, teamA: string, teamB: string, slot: number) => ({ _id: id, teamA, teamB, slot });

test("never the own club (also matched by name), never two games at once", () => {
  const games = [game("1", "A", "B", 0), game("2", "C", "D", 0), game("3", "A", "C", 1)];
  const a = ref("a", { clubName: " club a " });
  const x = ref("x");
  const plan = proposeReferees(games, [], [a, x], teams);
  assert.equal(plan.get("1"), "x");
  assert.equal(plan.get("2"), "a", "allowed, although the own club plays next door");
  assert.equal(plan.get("3"), "x");
  assert.deepEqual(refereeConflicts(games[0]!, a, games, teams), ["own-club"]);
  assert.deepEqual(refereeConflicts(games[1]!, a, games, teams), ["club-plays"]);
});

test("the work is spread; a pure tournament lead and missing candidates leave a gap", () => {
  const games = [0, 1, 2, 3].map((s) => game(String(s), "A", "B", s));
  const plan = [...proposeReferees(games, [], [ref("x"), ref("y")], teams).values()];
  assert.equal(plan.filter((r) => r === "x").length, 2);
  assert.equal(proposeReferees(games.slice(0, 1), [], [ref("l", { lead: true, leadOnly: true })], teams).get("0"), undefined);
});
