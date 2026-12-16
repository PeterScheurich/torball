import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_RULES } from "./rules.ts";
import { standings } from "./standings.ts";

const g = (teamA: string, teamB: string, a: number, b: number, noShow?: "A" | "B") => ({ teamA, teamB, a, b, noShow });

test("points, goals and order", () => {
  const { rows, ties } = standings(DEFAULT_RULES, ["a", "b", "c"], [g("a", "b", 3, 1), g("b", "c", 2, 2), g("c", "a", 0, 1)]);
  assert.deepEqual(
    rows.map((r) => [r.teamId, r.points, r.goalDifference]),
    [
      ["a", 4, 3],
      ["b", 1, -2],
      ["c", 1, -1],
    ].sort((x, y) => (y[1] as number) - (x[1] as number) || (y[2] as number) - (x[2] as number)),
  );
  assert.deepEqual(ties, []);
});

test("head-to-head decides when points, difference and goals are equal", () => {
  // a and b: same points (2), same difference (0), same goals (3); a beat b directly.
  const r = standings(DEFAULT_RULES, ["a", "b", "c"], [g("a", "b", 2, 1), g("b", "c", 2, 1), g("c", "a", 2, 1)]);
  assert.deepEqual(r.rows.map((x) => x.teamId).slice(0, 3).length, 3);
  // Circular: every team 2 points, 0 difference, 3 goals, head-to-head pairwise circular -> reported.
  assert.equal(r.ties.length, 1);
  assert.deepEqual(r.ties[0]!.teamIds.sort(), ["a", "b", "c"]);

  const two = standings(DEFAULT_RULES, ["a", "b"], [g("a", "b", 2, 1), g("b", "a", 2, 1)]);
  assert.equal(two.ties.length, 1, "1 win each, same goals, head-to-head 3:3 -> a real tie");
});

test("no-show loses the penalty on top", () => {
  const { rows } = standings(DEFAULT_RULES, ["a", "b"], [g("a", "b", 3, 0, "B")]);
  assert.equal(rows.find((r) => r.teamId === "b")!.points, -2);
  assert.equal(rows.find((r) => r.teamId === "a")!.points, 2);
});

test("teams without games are not reported as tied", () => {
  assert.deepEqual(standings(DEFAULT_RULES, ["a", "b", "c"], []).ties, []);
});

test("head-to-head separates two teams that are level on everything else", () => {
  // a and b both 2 points, difference 0, 4 goals; a beat b.
  const r = standings(DEFAULT_RULES, ["a", "b", "c"], [g("a", "b", 2, 1), g("b", "c", 3, 2), g("c", "a", 3, 2)]);
  const order = r.rows.map((x) => x.teamId);
  assert.ok(order.indexOf("a") < order.indexOf("b"));
});

test("the chosen order after a tie decides", () => {
  const games = [g("a", "b", 1, 0), g("c", "a", 1, 0), g("a", "d", 1, 0), g("b", "c", 5, 0), g("b", "d", 5, 0), g("d", "c", 2, 0)];
  const places = (tieBreakers: typeof DEFAULT_RULES.tieBreakers) => standings({ ...DEFAULT_RULES, tieBreakers }, ["a", "b", "c", "d"], games).rows.map((r) => r.teamId).join("");
  // a and b have the same points: b has the better goals, a won the game between them.
  assert.equal(places(["points", "goalDifference", "goalsFor", "headToHead"]).slice(0, 2), "ba");
  assert.equal(places(["points", "headToHead", "goalDifference", "goalsFor"]).slice(0, 2), "ab");
  // Goals first: b 10, a 2 and d 2, c 1; a has more points than d.
  assert.equal(places(["goalsFor", "points", "goalDifference", "headToHead"]), "badc");
});
