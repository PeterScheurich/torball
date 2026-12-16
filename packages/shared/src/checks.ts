// "Check the tournament": what deserves a look before the day. Nothing is blocked - the software
// warns, the lead decides. Ported from the first version (turnierPruefung.ts).
import type { GameDoc, PlayerDoc, RefereeDoc, TeamDoc } from "./documents.ts";
import { moduleOn, type ModuleSettings } from "./modules.ts";
import type { Rules } from "./rules.ts";
import { groupPairings, modeHints, type ModeSettings } from "./finals.ts";
import { fieldsOutdated, scheduleOutdated, scheduleWarnings } from "./schedule.ts";

export type CheckId = "teams" | "squadSize" | "sighted" | "duplicateNumbers" | "singleDigit" | "classification" | "schedule" | "sameSlot" | "backToBack" | "groups" | "refereeLead";
export interface Check {
  id: CheckId;
  ok: boolean;
  /** Teams concerned, by name. */
  teams: string[];
}

type SquadRules = Pick<Rules, "maxPlayers" | "maxSighted" | "singleDigitNumbers" | "classification">;

const SQUAD_CHECKS: { id: CheckId; applies(r: SquadRules): boolean; bad(squad: readonly PlayerDoc[], r: SquadRules): boolean }[] = [
  { id: "squadSize", applies: () => true, bad: (s, r) => s.length > r.maxPlayers },
  { id: "sighted", applies: () => true, bad: (s, r) => s.filter((p) => p.sighted).length > r.maxSighted },
  {
    id: "duplicateNumbers",
    applies: () => true,
    bad: (s) => {
      const numbers = s.flatMap((p) => (p.number === undefined ? [] : [p.number]));
      return new Set(numbers).size < numbers.length;
    },
  },
  { id: "singleDigit", applies: (r) => r.singleDigitNumbers, bad: (s) => s.some((p) => (p.number ?? 0) > 9) },
  { id: "classification", applies: (r) => r.classification, bad: (s) => s.some((p) => !p.sighted && !p.classification) },
];

/** What is wrong with one squad, for a warning right where it is entered. */
export const squadProblems = (rules: SquadRules, squad: readonly PlayerDoc[]): CheckId[] =>
  SQUAD_CHECKS.filter((c) => c.applies(rules) && c.bad(squad, rules)).map((c) => c.id);

export function checkTournament(d: { rules: SquadRules & Pick<Rules, "mode" | "fields">; teams: readonly TeamDoc[]; players: readonly PlayerDoc[]; games: readonly GameDoc[]; mode?: ModeSettings; modules?: ModuleSettings; referees?: readonly RefereeDoc[] }): Check[] {
  const { rules, teams, players, games } = d;
  const squads = teams.map((team) => ({ team, squad: players.filter((p) => p.teamId === team._id) }));
  const byTeam = (id: CheckId, bad: (squad: PlayerDoc[]) => boolean): Check => {
    const hit = squads.filter((s) => bad(s.squad)).map((s) => s.team.name);
    return { id, ok: hit.length === 0, teams: hit };
  };
  const warnings = scheduleWarnings(games);
  const bySchedule = (id: CheckId, kind: string): Check => {
    const ids = new Set(games.filter((g) => warnings.get(g._id)?.includes(kind)).flatMap((g) => [g.teamA, g.teamB]));
    return { id, ok: ids.size === 0, teams: teams.filter((x) => ids.has(x._id)).map((x) => x.name) };
  };
  const groupGames = games.filter((g) => !g.final);
  const wanted = groupPairings(teams, d.mode?.groups ?? 1, rules.mode, false, d.mode?.groupFields);
  const anyPlayers = players.length > 0;
  return [
    { id: "teams", ok: teams.length >= 2, teams: [] },
    ...(anyPlayers
      ? SQUAD_CHECKS.filter((c) => c.applies(rules)).map((c) => byTeam(c.id, (s) => c.bad(s, rules)))
      : []),
    ...(d.mode && (d.mode.groups > 1 || d.mode.finals > 0 || d.mode.games) ? [{ id: "groups" as const, ok: modeHints(d.mode, teams).every((h) => h.id === "unequal" || h.id === "noOpponent"), teams: [] }] : []),
    { id: "schedule", ok: games.length > 0 && !scheduleOutdated(groupGames, wanted) && !fieldsOutdated(groupGames, wanted, rules.fields), teams: [] },
    ...(games.length ? [bySchedule("sameSlot", "same-slot"), bySchedule("backToBack", "back-to-back")] : []),
    ...(moduleOn(d.modules, "referees") ? [{ id: "refereeLead" as const, ok: d.referees?.filter((r) => r.lead).length === 1, teams: [] }] : []),
  ];
}
