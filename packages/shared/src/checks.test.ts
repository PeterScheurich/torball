import { test } from "node:test";
import assert from "node:assert/strict";
import { checkTournament, squadProblems } from "./checks.ts";
import { DEFAULT_RULES, moveSlot, slotStart } from "./rules.ts";
import { changeField, swapGames } from "./schedule.ts";
import type { GameDoc, PlayerDoc, TeamDoc } from "./documents.ts";

const team = (id: string) => ({ _id: id, docType: "team", tournamentId: "t", name: id }) as TeamDoc;
const player = (id: string, rest: Partial<PlayerDoc>) => ({ _id: id, docType: "player", tournamentId: "t", teamId: "A", lastName: id, ...rest }) as PlayerDoc;
const game = (id: string, teamA: string, teamB: string, slot: number, field = 1) => ({ _id: id, docType: "game", tournamentId: "t", teamA, teamB, slot, field }) as GameDoc;
const failed = (d: Parameters<typeof checkTournament>[0]) => checkTournament(d).filter((c) => !c.ok).map((c) => c.id);

test("checks name what deserves a look, the classification only if the rules ask for it", () => {
  const players = [player("p1", { number: 1, sighted: true }), player("p2", { number: 1, sighted: true }), player("p3", { number: 12 })];
  const d = { rules: DEFAULT_RULES, teams: [team("A"), team("B")], players, games: [game("g", "A", "B", 0)] };
  assert.deepEqual(failed(d), ["sighted", "duplicateNumbers", "singleDigit"]);
  assert.ok(failed({ ...d, rules: { ...DEFAULT_RULES, classification: true } }).includes("classification"));
  assert.deepEqual(failed({ ...d, players: [], games: [] }), ["schedule"]);
});

test("moving a slot moves everything after it, and never into the game before", () => {
  const time = (slot: number, delays = {}) => {
    const d = new Date(slotStart(DEFAULT_RULES, "2027-01-16", slot, delays)!);
    return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  };
  assert.equal(time(2), "10:50");
  const lunch = moveSlot(DEFAULT_RULES, {}, 2, "11:50")!;
  assert.deepEqual(lunch, { 2: 60 });
  assert.equal(time(1, lunch), "10:25");
  assert.equal(time(3, lunch), "12:15");
  const later = moveSlot(DEFAULT_RULES, lunch, 3, "12:30")!;
  assert.deepEqual(moveSlot(DEFAULT_RULES, later, 2, "10:50"), { 3: 15 }, "back to the plan");
  assert.equal(moveSlot(DEFAULT_RULES, {}, 2, "10:30"), null);
});

test("swapping games refuses a team playing twice at once", () => {
  const games = [game("1", "A", "B", 0), game("2", "C", "D", 0, 2), game("3", "A", "C", 1), game("4", "B", "D", 1, 2)];
  assert.equal(swapGames(games, games[0]!, games[2]!), null, "A and B against C would need C twice");
  const [x, y] = swapGames([games[0]!, games[2]!], games[0]!, games[2]!)!;
  assert.deepEqual([x.slot, y.slot], [1, 0]);
});

test("a game changes its field; a game that is there at that time changes places with it", () => {
  const games = [game("1", "A", "B", 0), game("2", "C", "D", 0, 2), game("3", "A", "C", 1)];
  const at = (list: typeof games) => list.map((g) => `${g._id}:${g.slot}/${g.field ?? 1}`);
  const id = games.map((g) => g._id);
  assert.deepEqual(at(changeField(games, games[0]!, 2)), [`${id[0]}:0/2`, `${id[1]}:0/1`]);
  assert.deepEqual(at(changeField(games, games[2]!, 2)), [`${id[2]}:1/2`], "nothing there at that time");
});

test("one squad: the same checks as for the whole tournament", () => {
  const rules = { maxPlayers: 2, maxSighted: 1, singleDigitNumbers: true, classification: false };
  const p = (n: number, sighted = false) => ({ number: n, sighted }) as PlayerDoc;
  assert.deepEqual(squadProblems(rules, [p(1, true), p(2)]), []);
  assert.deepEqual(squadProblems(rules, [p(1, true), p(2, true)]), ["sighted"]);
  assert.deepEqual(squadProblems(rules, [p(1), p(1), p(12)]), ["squadSize", "duplicateNumbers", "singleDigit"]);
});

test("with referees somebody has to be the tournament lead", () => {
  const d = { rules: DEFAULT_RULES, teams: [team("A"), team("B")], players: [], games: [game("g", "A", "B", 0)], modules: { referees: true } };
  const r = (lead: boolean) => ({ _id: "r", docType: "referee" as const, tournamentId: "t", lastName: "R", lead });
  assert.deepEqual(failed({ ...d, referees: [r(false)] }), ["refereeLead"]);
  assert.deepEqual(failed({ ...d, referees: [r(true)] }), []);
  assert.deepEqual(failed({ ...d, modules: {} }), []);
});
