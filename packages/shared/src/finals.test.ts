import { test } from "node:test";
import assert from "node:assert/strict";
import type { GameDoc, ResultDoc, TeamDoc } from "./documents.ts";
import { buildFinals, closingMisplaced, cleanMode, depth, finalRanking, finalsOutdated, groupPairings, groupTables, modeHints, placeFinals, resolveGames, type ModeSettings } from "./finals.ts";
import type { GameResult } from "./protocol.ts";
import { DEFAULT_RULES } from "./rules.ts";
import { scheduleWarnings, swapGames, swapSides } from "./schedule.ts";

const mode = (m: Partial<ModeSettings> = {}): ModeSettings => ({ groups: 2, finals: 4, third: true, placement: true, ...m });
const team = (id: string, group: "A" | "B") => ({ _id: id, docType: "team", tournamentId: "t", name: id, group }) as TeamDoc;
const teams = [1, 2, 3].flatMap((n) => [team(`a${n}`, "A"), team(`b${n}`, "B")]);
const short = (s: object) => Object.values(s).reverse().join("");
const plan = (m: Partial<ModeSettings>, sizes: number[]) => buildFinals(mode(m), sizes).map((d) => `${d.key}:${short(d.a)}-${short(d.b)}`);

test("the built pairings are the decided ones", () => {
  assert.deepEqual(plan({}, [3, 3]), ["P5:A3-B3", "SF1:A1-B2", "SF2:B1-A2", "P3:SF1-SF2", "F:SF1-SF2"]);
  assert.deepEqual(plan({ finals: 8, placement: false }, [4, 4]).slice(0, 4), ["QF1:A1-B4", "QF2:A2-B3", "QF3:B1-A4", "QF4:B2-A3"]);
  assert.deepEqual(plan({ finals: 6, placement: false }, [3, 3]).slice(0, 4), ["QF1:A2-B3", "QF2:B2-A3", "SF1:A1-QF1", "SF2:B1-QF2"]);
  assert.deepEqual(plan({ finals: 0 }, [3, 4]), ["P5:A3-B3", "P3:A2-B2", "P1:A1-B1"]);
  assert.deepEqual(plan({ groups: 1, finals: 4 }, [7]), ["P5:5-6", "SF1:1-4", "SF2:2-3", "P3:SF1-SF2", "F:SF1-SF2"]);
  assert.deepEqual(plan({ groups: 1, finals: 0 }, [7]), []);
});

test("hints about sizes, missing groups and broken own games", () => {
  assert.deepEqual(modeHints(mode(), teams), []);
  assert.deepEqual(modeHints(mode({ finals: 8 }), teams), [{ id: "tooFew", finals: 8 }]);
  assert.deepEqual(modeHints(mode(), [...teams, team("a4", "A")]), [{ id: "unequal" }, { id: "noOpponent", place: 4, group: "A" }]);
  const own = [{ key: "x", a: { winner: "y" }, b: { place: 1 } }, { key: "y", a: { winner: "x" }, b: { place: 2 } }];
  assert.equal(depth(own, "x"), undefined);
  assert.deepEqual(modeHints(mode({ games: own }), teams).map((h) => h.id), ["broken", "broken"]);
});

/** A whole tournament: group games first, then the final games. */
function setup(fields = 1) {
  const games: GameDoc[] = groupPairings(teams, 2, "single").map((p, i) => ({ _id: `game:g${i}`, docType: "game", tournamentId: "t", teamA: p.teamA, teamB: p.teamB, slot: i, field: 1 }));
  for (const { def, slot, field } of placeFinals(buildFinals(mode(), [3, 3]), games.length, fields))
    games.push({ _id: `game:${def.key}`, docType: "game", tournamentId: "t", teamA: "", teamB: "", slot, field, final: def });
  const results = new Map<string, GameResult>();
  // The lower number wins every group game.
  for (const g of games.filter((x) => !x.final)) results.set(g._id, { gameId: g._id, a: 2, b: g.teamB.endsWith("3") ? 0 : 1 });
  return { rules: DEFAULT_RULES, groups: 2, teams, games, results };
}
const pair = (d: ReturnType<typeof resolveGames<GameDoc>>, key: string) => d.games.filter((g) => g.final?.key === key).map((g) => `${g.teamA}-${g.teamB}`)[0];

test("teams of the final games follow from the results, round by round", () => {
  const d = setup();
  assert.equal(pair(resolveGames(d), "SF1"), "a1-b2");
  assert.equal(pair(resolveGames(d), "P5"), "a3-b3");
  assert.equal(pair(resolveGames(d), "F"), "-");
  d.results.set("game:SF1", { gameId: "game:SF1", a: 3, b: 0 });
  assert.equal(pair(resolveGames(d), "F"), "a1-");
  d.results.set("game:SF2", { gameId: "game:SF2", a: 1, b: 1 });
  assert.equal(pair(resolveGames(d), "F"), "a1-", "a draw leaves it open");
  d.games.find((g) => g._id === "game:SF2")!.winner = "B";
  const r = resolveGames(d);
  assert.equal(pair(r, "F"), "a1-a2");
  assert.equal(pair(r, "P3"), "b2-b1");
  d.results.set("game:F", { gameId: "game:F", a: 0, b: 1 });
  assert.deepEqual(finalRanking(r.games, d.results), [{ place: 1, teamId: "a2" }, { place: 2, teamId: "a1" }]);
  // Final games never count in the tables.
  assert.equal(groupTables({ ...d, games: r.games })[0]!.rows[0]!.played, 2);
});

test("an unfinished group or a tie keeps the places open until the lead decides", () => {
  const d = setup();
  const last = d.games.find((g) => g.teamA === "a2" && g.teamB === "a3")!;
  d.results.delete(last._id);
  assert.equal(pair(resolveGames(d), "SF1"), "-b2");
  for (const g of d.games.filter((x) => !x.final && x.teamA.startsWith("a"))) d.results.set(g._id, { gameId: g._id, a: 1, b: 1 });
  assert.equal(pair(resolveGames(d), "SF1"), "-b2");
  assert.equal(pair(resolveGames({ ...d, order: { A: ["a3"] } }), "SF1"), "a3-b2");
  assert.equal(pair(resolveGames({ ...d, order: { A: ["a3"] } }), "SF2"), "b1-");
  assert.equal(pair(resolveGames({ ...d, order: { A: ["a3", "a1"] } }), "SF2"), "b1-a1");
  assert.deepEqual(groupTables({ ...d, order: { A: ["a3"], B: ["b3"] } }).map((x) => x.decided), [true, false]);
});

test("a game that was played keeps its teams, and the contradiction is reported", () => {
  const d = setup();
  const entered = [{ gameId: "game:SF1", a: 1, b: 0, teams: ["a2", "b2"] }] as unknown as ResultDoc[];
  const r = resolveGames({ ...d, entered });
  assert.equal(pair(r, "SF1"), "a2-b2");
  assert.deepEqual([...r.conflicts], ["game:SF1"]);
});

test("final games come after the games they wait for, also when moved by hand", () => {
  const placed = (fields: number) => placeFinals(buildFinals(mode(), [3, 3]), 6, fields).map((x) => [x.def.key, x.slot, x.field].join(" "));
  assert.deepEqual(placed(1), ["P5 6 1", "SF1 7 1", "SF2 8 1", "P3 9 1", "F 10 1"]);
  assert.deepEqual(placed(2), ["P5 6 1", "SF1 6 2", "SF2 7 1", "P3 8 1", "F 9 1"]);
  const { games } = setup();
  const at = (key: string) => games.find((g) => g.final?.key === key)!;
  assert.equal(scheduleWarnings(games).get("game:F"), undefined);
  assert.equal(swapGames(games, at("SF2"), at("P3")), null);
  assert.equal(swapGames(games, at("P5"), games[0]!), null);
  assert.ok(swapGames(games, at("P3"), at("F")));
});

test("sides can be swapped, also in a final game, and the plan still fits the mode", () => {
  const { games } = setup();
  const f = games.find((g) => g.final?.key === "F")!;
  const swapped = swapSides(f);
  assert.deepEqual([swapped.final!.a, swapped.final!.b], [f.final!.b, f.final!.a]);
  assert.equal(finalsOutdated(buildFinals(mode(), [3, 3]), games.map((g) => (g === f ? swapped : g))), false);
});

test("changed settings are noticed; stored templates are checked", () => {
  const { games } = setup();
  assert.equal(finalsOutdated(buildFinals(mode(), [3, 3]), games), false);
  assert.equal(finalsOutdated(buildFinals(mode({ third: false }), [3, 3]), games), true);
  assert.deepEqual(cleanMode({ ...mode(), evil: 1, games: [{ key: "x", a: { winner: "y", z: 1 }, b: { place: 2, group: "A" }, secret: 1 }] }), {
    ...mode(),
    games: [{ key: "x", a: { winner: "y" }, b: { place: 2, group: "A" } }],
  });
  assert.equal(cleanMode({ groups: 9, finals: 4 }), undefined);
  // A fixed team belongs to one tournament, not into a template.
  assert.equal(cleanMode({ ...mode(), games: [{ key: "x", a: { team: "t" }, b: { place: 1 } }] }), undefined);
});

test("several fields: place 3 and the final come last, one after the other on the same field", () => {
  const defs = buildFinals({ groups: 2, finals: 4, third: true, placement: true }, [4, 4]);
  const place = (fields: number, finalField?: number) => placeFinals(defs, 6, fields, finalField).map((x) => `${x.def.key}:${x.slot}/${x.field}`);
  assert.deepEqual(place(2), ["P7:6/1", "P5:6/2", "SF1:7/1", "SF2:7/2", "P3:8/1", "F:9/1"]);
  assert.deepEqual(place(2, 2).slice(-2), ["P3:8/2", "F:9/2"]);
  assert.deepEqual(place(2, 0).slice(-2), ["P3:8/1", "F:8/2"], "at the same time if wanted");
  assert.deepEqual(place(1).slice(-2), ["P3:10/1", "F:11/1"]);
  assert.deepEqual(place(1, 2), place(1), "a field that is gone does not matter");
});

test("closing games planned differently are noticed", () => {
  const defs = buildFinals({ groups: 2, finals: 4, third: true, placement: true }, [4, 4]);
  const games = (fields: number, f?: number) => placeFinals(defs, 6, fields, f).map(({ def, slot, field }) => ({ final: def, slot, field }));
  for (const f of [undefined, 2, 0]) assert.equal(closingMisplaced(games(2, f), 2, f), false, `set to ${f}`);
  assert.equal(closingMisplaced(games(2, 0), 2), true);
  assert.equal(closingMisplaced(games(2, 1), 2, 2), true);
  assert.equal(closingMisplaced(games(2, 1), 2, 0), true);
  assert.equal(closingMisplaced(games(1), 1, 2), false);
});
