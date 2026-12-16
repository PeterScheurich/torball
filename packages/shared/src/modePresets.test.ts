import { test } from "node:test";
import assert from "node:assert/strict";
import type { GameDoc, TeamDoc } from "./documents.ts";
import { buildFinals, cleanMode, finalRanking, groupPairings, GROUPS, modeHints, placeFinals, resolveGames, teamsByGroup, type ModeSettings } from "./finals.ts";
import { MODE_PRESETS, sameMode, type ModePreset } from "./modePresets.ts";
import type { GameResult } from "./protocol.ts";
import { DEFAULT_RULES } from "./rules.ts";

const PRESETS: readonly ModePreset[] = MODE_PRESETS;
const teamsFor = (n: number, groups: number) => Array.from({ length: n }, (_, i) => ({ _id: `t${i + 1}`, docType: "team", tournamentId: "t", name: `t${i + 1}`, group: GROUPS[i % groups] }) as TeamDoc);

/** Plays a whole tournament: the lower number always wins. */
function play(mode: ModeSettings, n: number) {
  const teams = teamsFor(n, mode.groups);
  const games: GameDoc[] = groupPairings(teams, mode.groups, "single").map((p, i) => ({ _id: `game:g${i}`, docType: "game", tournamentId: "t", teamA: p.teamA, teamB: p.teamB, slot: i, field: 1 }));
  const defs = buildFinals(mode, teamsByGroup(teams, mode.groups).map((x) => x.teams.length));
  for (const { def, slot, field } of placeFinals(defs, games.length, 2)) games.push({ _id: `game:${def.key}`, docType: "game", tournamentId: "t", teamA: "", teamB: "", slot, field, final: def });
  const results = new Map<string, GameResult>();
  const d = { rules: DEFAULT_RULES, groups: mode.groups, teams, games, results };
  for (const { _id } of [...games].sort((a, b) => a.slot! - b.slot!)) {
    const g = resolveGames(d).games.find((x) => x._id === _id)!;
    assert.ok(g.teamA && g.teamB && g.teamA !== g.teamB, `${_id} has two different teams when it is its turn`);
    const first = Number(g.teamA.slice(1)) < Number(g.teamB.slice(1));
    results.set(_id, { gameId: _id, a: first ? 2 : 1, b: first ? 1 : 2 });
  }
  return { teams, ranking: finalRanking(resolveGames(d).games, results) };
}

for (const p of PRESETS) {
  test(`preset ${p.id} plays through to the end`, () => {
    const { teams, ranking } = play(p.value, p.teams);
    assert.deepEqual(modeHints(p.value, teams), []);
    assert.deepEqual(cleanMode(p.value) && sameMode(p.value, cleanMode(p.value)!), true, "can be saved as a template");
    assert.equal(new Set(ranking.map((r) => r.place)).size, ranking.length);
    assert.equal(new Set(ranking.map((r) => r.teamId)).size, ranking.length);
    if (ranking.length) assert.equal(ranking[0]!.teamId, "t1", "the best team wins");
    if (p.exactly) assert.equal(ranking.length, p.teams, "every place is played for");
  });
}

test("a preset with too few teams says which place is missing", () => {
  const preset = PRESETS.find((p) => p.id === "twoConsolation")!;
  assert.deepEqual(modeHints(preset.value, teamsFor(7, 2)), [{ id: "unequal" }, { id: "noPlace", place: 4, group: "B" }]);
});
