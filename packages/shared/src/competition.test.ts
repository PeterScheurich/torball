import { test } from "node:test";
import assert from "node:assert/strict";
import { matchdayOf, nextMatchday, OVERALL, overallScorers, overallTables, type Competition } from "./competition.ts";
import type { GameDoc, SettingDoc, TeamDoc, TournamentDoc } from "./documents.ts";
import { gameResults } from "./protocol.ts";
import { publicView } from "./publicView.ts";
import { withDefaults } from "./rules.ts";

const T = { tournamentId: "t1", _rev: "1-x" };
const day1 = [
  { _id: "tournament", docType: "tournament", ...T, name: "Spieltag 1", date: "2027-01-10", venue: "Halle", address: "Weg 1", closedAt: "2027-01-10" },
  { _id: "setting:rules", docType: "setting", ...T, value: { startTime: "09:00", pointsWin: 3 } },
  { _id: "setting:public", docType: "setting", ...T, value: { results: true } },
  ...["a", "b", "c"].map((n) => ({ _id: `team:${n}`, docType: "team", ...T, name: n.toUpperCase() })),
  { _id: "player:1", docType: "player", ...T, teamId: "team:a", lastName: "Kern" },
  { _id: "game:1", docType: "game", ...T, teamA: "team:a", teamB: "team:b", slot: 0, field: 1, refereeId: "referee:1" },
  { _id: "game:2", docType: "game", ...T, teamA: "team:a", teamB: "team:c", slot: 1, field: 1 },
  { _id: "game:f", docType: "game", ...T, teamA: "", teamB: "", slot: 2, field: 1, final: { key: "F", a: { place: 1 }, b: { place: 2 }, decides: 1 } },
  { _id: "result:1", docType: "result", ...T, gameId: "game:1", a: 4, b: 1, enteredAt: "x" },
  { _id: "result:2", docType: "result", ...T, gameId: "game:2", a: 0, b: 0, enteredAt: "x" },
  { _id: "result:f", docType: "result", ...T, gameId: "game:f", a: 9, b: 0, enteredAt: "x", teams: ["team:a", "team:c"] },
];
const tournament: TournamentDoc = { _id: "tournament", _rev: "1-new", docType: "tournament", tournamentId: "t2", name: "Spieltag 2", date: "2027-02-14" };
const day2 = nextMatchday(day1, { tournament, mirror: true, venue: "Andere Halle" });
const of = <X>(type: string) => day2.filter((d) => d.docType === type) as unknown as X[];

test("the next matchday takes teams, squads and rules along, and swaps home and away", () => {
  assert.equal(of<TeamDoc>("team").length, 3);
  assert.ok(day2.every((d) => (d as { tournamentId?: string }).tournamentId === "t2"));
  assert.deepEqual(day2.filter((d) => d._rev).map((d) => d._id), ["tournament"]);
  const t = day2[0] as unknown as TournamentDoc;
  assert.deepEqual([t.name, t.venue, t.closedAt], ["Spieltag 2", "Andere Halle", undefined]);
  // The address belongs to the venue.
  const address = (venue?: string) => (nextMatchday(day1, { tournament, mirror: false, venue })[0] as unknown as TournamentDoc).address;
  assert.deepEqual([t.address, address("Halle"), address()], [undefined, "Weg 1", undefined]);
  const games = of<GameDoc>("game");
  assert.deepEqual(games.map((g) => [g.teamA, g.teamB]), [["team:b", "team:a"], ["team:c", "team:a"], ["", ""]]);
  assert.equal(games[0]!.start, new Date("2027-02-14T09:00:00").toISOString());
  assert.equal(games[0]!.refereeId, undefined);
  assert.equal(of("result").length, 0);
  assert.equal(day2.some((d) => d._id === "setting:public"), false);
  assert.equal(nextMatchday(day1, { tournament, mirror: false }).some((d) => d.docType === "game"), false);
});

test("a third matchday knows both before it", () => {
  const day3 = nextMatchday(day2, { tournament: { ...tournament, tournamentId: "t3" }, mirror: true });
  const c = day3.find((d) => d._id === "setting:competition") as unknown as SettingDoc<Competition>;
  assert.deepEqual(c.value.earlier.map((d) => d.name), ["Spieltag 1", "Spieltag 2"]);
});

test("the overall table adds up all matchdays, without final games and with teams that have left", () => {
  const earlier = [matchdayOf(day1)];
  assert.equal(earlier[0]!.games.length, 2);
  const games = of<GameDoc>("game");
  const entered = [{ _id: "result:x", docType: "result", tournamentId: "t2", gameId: games[0]!._id, a: 1, b: 2, enteredAt: "x" }] as never;
  const rules = withDefaults({ pointsWin: 3 });
  const { tables, teams } = overallTables({ rules, groups: 1, teams: of<TeamDoc>("team").filter((x) => x._id !== "team:c"), games, results: gameResults({ rules, entered, events: [], confirmations: [] }), earlier });
  assert.deepEqual(tables[0]!.rows.map((r) => [r.teamId, r.played, r.points, r.goalsFor]), [["team:a", 3, 7, 6], ["team:c", 1, 1, 0], ["team:b", 2, 0, 2]]);
  assert.equal(teams.find((x) => x._id === "team:c")?.name, "C");
});

test("a tie in the overall table has its own decision", () => {
  const rules = withDefaults({});
  const earlier = [{ tournamentId: "t1", name: "1", teams: [], games: [{ teamA: "a", teamB: "b", a: 1, b: 1 }] }];
  const d = { rules, groups: 1, teams: ["a", "b"].map((x) => ({ _id: x, name: x })), games: [], results: new Map(), earlier };
  assert.equal(overallTables({ ...d, order: { "": ["b"] } }).tables[0]!.ties.length, 1);
  assert.equal(overallTables({ ...d, order: { [OVERALL]: ["b"] } }).tables[0]!.rows[0]!.teamId, "b");
});

test("scorers add up by player", () => {
  const s = (key: string, goals: number, name = key) => ({ key, name, teamId: "a", goals });
  const sum = overallScorers([{ tournamentId: "", name: "", teams: [], games: [], scorers: [s("p1", 2, "Alt"), s("p2", 5)] }], [s("p1", 4, "Neu")]);
  assert.deepEqual(sum.map((x) => [x.name, x.goals]), [["Neu", 6], ["p2", 5]]);
});

test("earlier results only become public together with the overall table", () => {
  const released = (value: object) => publicView([...day2, { _id: "setting:public", docType: "setting", value } as never]);
  assert.equal(released({ results: true })!.earlier, undefined);
  assert.equal(released({ overall: true }), null);
  assert.equal(released({ results: true, overall: true })!.earlier![0]!.games.length, 2);
});
