import { test } from "node:test";
import assert from "node:assert/strict";
import { fieldsOutdated, gameNumbers, moveToNumber, pairings, planSchedule, scheduleOutdated, scheduleWarnings, type PlanTeam } from "./schedule.ts";
import { cleanRules, DEFAULT_RULES, parseScore, rulesProblem, slotMinutes, slotStart, withDefaults } from "./rules.ts";

const teams = (n: number, club?: (i: number) => string): PlanTeam[] =>
  Array.from({ length: n }, (_, i) => ({ id: `t${i}`, ...(club ? { clubId: club(i) } : {}) }));

/** Deterministic random numbers, so a failing case can be repeated. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
}

test("everyone meets everyone once; double swaps home and away", () => {
  assert.equal(pairings(teams(6), "single").length, 15);
  const d = pairings(teams(3), "double");
  assert.equal(d.length, 6);
  assert.deepEqual([d[0]!.teamA, d[0]!.teamB], ["t0", "t1"]);
  assert.deepEqual([d[3]!.teamA, d[3]!.teamB], ["t1", "t0"]);
});

test("one field, five to eight teams: no back-to-back game", () => {
  for (const n of [5, 6, 7, 8]) {
    const plan = planSchedule(pairings(teams(n), "single"), 1, seeded(n));
    assert.equal(plan.length, (n * (n - 1)) / 2);
    assert.equal(plan.filter((g) => g.warning).length, 0, `${n} teams`);
    assert.equal(scheduleWarnings(plan.map((g, i) => ({ ...g, _id: String(i) }))).size, 0);
  }
});

test("three teams on one field: back-to-back is unavoidable and marked", () => {
  const plan = planSchedule(pairings(teams(3), "single"), 1, seeded(1));
  assert.ok(plan.some((g) => g.warning === "back-to-back"));
});

test("two fields: no team twice in a slot", () => {
  const plan = planSchedule(pairings(teams(8), "double"), 2, seeded(2));
  assert.equal(plan.length, 56);
  const warnings = scheduleWarnings(plan.map((g, i) => ({ ...g, _id: String(i) })));
  assert.ok(![...warnings.values()].flat().includes("same-slot"));
  assert.ok(plan.every((g) => g.field === 1 || g.field === 2));
});

test("club derbies come first", () => {
  const plan = planSchedule(pairings(teams(6, (i) => (i < 2 ? "club-x" : `c${i}`)), "single"), 1, seeded(3));
  const derbySlot = plan.find((g) => [g.teamA, g.teamB].sort().join() === "t0,t1")!.slot;
  assert.equal(derbySlot, 0);
});

test("game numbers follow slot, then field", () => {
  const n = gameNumbers([
    { _id: "b", slot: 1, field: 1 },
    { _id: "a", slot: 0, field: 2 },
    { _id: "c", slot: 0, field: 1 },
  ]);
  assert.deepEqual([n.get("c"), n.get("a"), n.get("b")], [1, 2, 3]);
});

test("hand-edited schedule: same slot and back-to-back are found", () => {
  const w = scheduleWarnings([
    { _id: "1", teamA: "x", teamB: "y", slot: 0 },
    { _id: "2", teamA: "x", teamB: "z", slot: 0 },
    { _id: "3", teamA: "y", teamB: "z", slot: 1 },
  ]);
  assert.deepEqual(w.get("1"), ["same-slot"]);
  assert.ok(w.get("3")!.includes("back-to-back"));
});

test("rules: slot length, start times, checks", () => {
  assert.equal(slotMinutes(DEFAULT_RULES), 25);
  const s1 = slotStart(DEFAULT_RULES, "2027-01-16", 1)!;
  assert.equal(new Date(s1).getHours(), 10);
  assert.equal(new Date(s1).getMinutes(), 25);
  assert.equal(slotStart(DEFAULT_RULES, undefined, 0), undefined);
  assert.equal(rulesProblem(DEFAULT_RULES), null);
  assert.match(rulesProblem({ ...DEFAULT_RULES, fields: 9 })!, /fields/);
  assert.match(rulesProblem({ ...DEFAULT_RULES, forfeitScore: "0:3" })!, /forfeit/);
  assert.deepEqual(parseScore("5:0"), { winner: 5, loser: 0 });
  assert.equal(withDefaults({ fields: 2 }).halves, 2);
});

test("a plan is outdated once a team is added or the mode changes", () => {
  const three = ["a", "b", "c"].map((id) => ({ id }));
  const games = pairings(three, "single").map((g) => ({ teamA: g.teamB, teamB: g.teamA }));
  assert.equal(scheduleOutdated(games, pairings(three, "single")), false);
  assert.equal(scheduleOutdated(games, pairings([...three, { id: "d" }], "single")), true);
  assert.equal(scheduleOutdated(games, pairings(three, "double")), true);
});

test("rules from outside: known fields of the right type only", () => {
  assert.deepEqual(cleanRules({ halfMinutes: 7, overtime: true, docType: "user" }), { halfMinutes: 7, overtime: true });
  assert.deepEqual(cleanRules(DEFAULT_RULES), DEFAULT_RULES);
  for (const bad of [null, [], { halfMinutes: "7" }, { halfMinutes: 0 }, { overtime: 1 }, { mode: "triple" }, { forfeitScore: "0:3" }, { tieBreakers: ["luck"] }, { tieBreakers: ["points", "points", "goalsFor", "headToHead"] }]) assert.equal(cleanRules(bad), null, JSON.stringify(bad));
});

const twoGroups = (a?: number, b?: number) => [
  ...pairings(teams(4), "single").map((p) => ({ ...p, ...(a ? { field: a } : {}) })),
  ...pairings(teams(4).map((x) => ({ id: `b${x.id}` })), "single").map((p) => ({ ...p, ...(b ? { field: b } : {}) })),
];

test("two groups on two fields: both fields are used, nobody plays twice in a row", () => {
  const plan = planSchedule(twoGroups(), 2, seeded(4));
  assert.equal(plan.filter((g) => g.field === 2).length, 6);
  assert.equal(plan.filter((g) => g.warning).length, 0);
});

test("a group with its own field plays only there", () => {
  for (const [a, b] of [[1, 2], [2, 1], [2, undefined], [1, 1]] as const) {
    const plan = planSchedule(twoGroups(a, b), 2, seeded(5));
    assert.equal(plan.length, 12);
    assert.ok(plan.filter((g) => g.teamA.startsWith("t")).every((g) => g.field === a));
    if (b) assert.ok(plan.filter((g) => g.teamA.startsWith("b")).every((g) => g.field === b));
    assert.equal(new Set(plan.map((g) => `${g.slot}/${g.field}`)).size, 12, "one game per slot and field");
    assert.equal(fieldsOutdated(plan, twoGroups(a, b), 2), false);
  }
});

test("a field that no longer exists is ignored", () => {
  assert.ok(planSchedule(twoGroups(1, 2), 1, seeded(6)).every((g) => g.field === 1));
});

test("fields changed after planning are noticed", () => {
  const one = planSchedule(twoGroups(), 1, seeded(7));
  const two = planSchedule(twoGroups(), 2, seeded(7));
  assert.equal(fieldsOutdated(one, twoGroups(), 1), false);
  assert.equal(fieldsOutdated(one, twoGroups(), 2), true, "a second field was added");
  assert.equal(fieldsOutdated(two, twoGroups(), 2), false);
  assert.equal(fieldsOutdated(two, twoGroups(), 1), true, "a field was taken away");
  assert.equal(fieldsOutdated(two, twoGroups(1, 2), 2), true, "a group got its own field");
  const three = pairings(teams(3), "single");
  assert.equal(fieldsOutdated(planSchedule(three, 2, seeded(8)), three, 2), false, "three teams never need a second field");
});

test("a game takes another number, the ones in between move along, begun games stay", () => {
  const games = ["ab", "cd", "ef", "ac", "bd"].map((x, i) => ({ _id: `game:${x}`, teamA: x[0]!, teamB: x[1]!, slot: i, field: 1 }));
  const after = (fixed: string[], id: string, to: number) => {
    const changed = moveToNumber(games, games.find((g) => g._id === `game:${id}`)!, to, (g) => fixed.includes(g.teamA + g.teamB));
    return changed && [...gameNumbers(games.map((g) => changed.find((c) => c._id === g._id) ?? g)).keys()].map((x) => x.slice(5)).join(" ");
  };
  assert.equal(after([], "bd", 2), "ab bd cd ef ac");
  assert.equal(after([], "ab", 4), "cd ef ac ab bd");
  assert.equal(after(["cd"], "bd", 1), "bd cd ab ef ac");
  assert.equal(after(["cd"], "bd", 2), null);
  assert.equal(after([], "ab", 9), null);
});

test("a game does not take a number where a team would play twice at the same time", () => {
  const games = [["a", "b", 0, 1], ["c", "d", 0, 2], ["a", "c", 1, 1]].map(([teamA, teamB, slot, field], i) => ({ _id: `game:${i}`, teamA, teamB, slot, field }) as { _id: string; teamA: string; teamB: string; slot: number; field: number });
  assert.equal(moveToNumber(games, games[2]!, 2, () => false), null);
});
