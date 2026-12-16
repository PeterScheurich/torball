// A competition over several matchdays: every matchday is a tournament of its own. A new matchday
// carries the results of the earlier ones along (setting:competition). So the overall table needs no
// other database: it works in the hall, without a connection and on the public page.
// Team and player ids stay the same from matchday to matchday, that is the whole link between them.
import type { ConfirmationDoc, EventDoc, GameDoc, PlayerDoc, ResultDoc, SettingDoc, TeamDoc, TournamentDoc } from "./documents.ts";
import { ids } from "./documents.ts";
import { groupTables, type GroupTable, type TieOrder } from "./finals.ts";
import { newId } from "./ids.ts";
import { moduleOn, type ModuleSettings } from "./modules.ts";
import { gameResults, type GameResult } from "./protocol.ts";
import { scorerList, type Scorer } from "./publicView.ts";
import { slotStart, withDefaults, type Rules } from "./rules.ts";

/** What later matchdays need to know about an earlier one. */
export interface Matchday {
  tournamentId: string;
  name: string;
  date?: string;
  teams: { id: string; name: string }[];
  /** Without final games: those do not count in a table. */
  games: { teamA: string; teamB: string; a: number; b: number; noShow?: "A" | "B" }[];
  /** Module "protocol". */
  scorers?: Scorer[];
}

/** Stored as setting:competition. The number of this matchday is `earlier.length + 1`. */
export interface Competition {
  earlier: Matchday[];
}

type AnyDoc = { _id: string; _rev?: string; docType?: string };

function reader(docs: readonly AnyDoc[]) {
  return {
    of: <T>(type: string) => docs.filter((d) => d.docType === type) as unknown as T[],
    setting: <T>(id: string) => (docs.find((d) => d._id === id) as SettingDoc<T> | undefined)?.value,
    tournament: docs.find((d) => d._id === ids.tournament) as TournamentDoc | undefined,
  };
}

/** The summary of a matchday from all its documents. */
export function matchdayOf(docs: readonly AnyDoc[]): Matchday {
  const { of, setting, tournament } = reader(docs);
  const events = of<EventDoc>("event");
  const rules = withDefaults(setting<Partial<Rules>>(ids.rules));
  const results = gameResults({ rules, entered: of<ResultDoc>("result"), events, confirmations: of<ConfirmationDoc>("confirmation") });
  return {
    tournamentId: tournament?.tournamentId ?? "",
    name: tournament?.name ?? "?",
    ...(tournament?.date ? { date: tournament.date } : {}),
    teams: of<TeamDoc>("team").map((x) => ({ id: x._id, name: x.name })),
    games: of<GameDoc>("game").flatMap((g) => {
      const r = results.get(g._id);
      return g.final || !r || r.live ? [] : [{ teamA: g.teamA, teamB: g.teamB, a: r.a, b: r.b, ...(r.noShow ? { noShow: r.noShow } : {}) }];
    }),
    ...(moduleOn(setting<ModuleSettings>(ids.modules), "protocol") ? { scorers: scorerList(events, of<PlayerDoc>("player")) } : {}),
  };
}

/**
 * The documents of the next matchday, made from all documents of the one before: teams, squads,
 * referees and settings as they are, the schedule with home and away swapped if wanted. Never
 * taken along: the venue (only its address if it is the same again), results, releases for the public, decisions after a tie.
 */
export function nextMatchday(docs: readonly AnyDoc[], next: { tournament: TournamentDoc; mirror: boolean; venue?: string }): AnyDoc[] {
  const { of, setting, tournament } = reader(docs);
  const { tournamentId, date } = next.tournament;
  const rules = withDefaults(setting<Partial<Rules>>(ids.rules));
  const copy = (d: AnyDoc) => {
    const { _rev, ...rest } = d;
    return { ...rest, tournamentId };
  };
  const { contact, notes } = tournament ?? {};
  const venue = next.venue?.trim();
  const address = venue && venue === tournament?.venue ? tournament.address : undefined;
  const out: AnyDoc[] = [
    { ...next.tournament, ...(venue ? { venue } : {}), ...(address ? { address } : {}), ...(contact ? { contact } : {}), ...(notes ? { notes } : {}) } as AnyDoc,
    ...[...of<AnyDoc>("team"), ...of<AnyDoc>("player"), ...of<AnyDoc>("referee")].map(copy),
    ...docs.filter((d) => [ids.rules, ids.modules, ids.mode].includes(d._id as never)).map(copy),
    {
      _id: ids.competition,
      docType: "setting",
      tournamentId,
      value: { earlier: [...(setting<Competition>(ids.competition)?.earlier ?? []), matchdayOf(docs)] } satisfies Competition,
    } as AnyDoc,
  ];
  if (next.mirror)
    for (const g of of<GameDoc>("game")) {
      const start = slotStart(rules, date, g.slot ?? 0);
      const game: GameDoc = {
        _id: `game:${newId()}`,
        docType: "game",
        tournamentId,
        teamA: g.final ? "" : g.teamB,
        teamB: g.final ? "" : g.teamA,
        slot: g.slot,
        field: g.field,
        ...(start ? { start } : {}),
        ...(g.final ? { final: g.final } : {}),
      };
      out.push(game);
    }
  return out;
}

/** Prefix of the overall table's entries in setting:order. */
export const OVERALL = "overall";

/** The tables over all matchdays, with the rules and groups of this one. */
export function overallTables(d: {
  rules: Rules;
  groups: number;
  teams: readonly Pick<TeamDoc, "_id" | "name" | "group">[];
  games: readonly Pick<GameDoc, "_id" | "teamA" | "teamB" | "final">[];
  results: ReadonlyMap<string, GameResult>;
  order?: TieOrder;
  earlier: readonly Matchday[];
}): { tables: GroupTable[]; teams: { _id: string; name: string }[] } {
  const teams: Pick<TeamDoc, "_id" | "name" | "group">[] = [...d.teams];
  // A team that no longer takes part keeps its points, and the others keep their games against it.
  for (const day of [...d.earlier].reverse()) for (const x of day.teams) if (!teams.some((y) => y._id === x.id)) teams.push({ _id: x.id, name: x.name });
  const results = new Map(d.results);
  const games = [...d.games];
  d.earlier.forEach((day, i) =>
    day.games.forEach((g, j) => {
      const _id = `${i}:${j}`;
      games.push({ _id, teamA: g.teamA, teamB: g.teamB });
      results.set(_id, { gameId: _id, a: g.a, b: g.b, noShow: g.noShow });
    }),
  );
  const order = Object.fromEntries(Object.entries(d.order ?? {}).flatMap(([k, v]) => (k.startsWith(OVERALL) ? [[k.slice(OVERALL.length), v]] : [])));
  return { tables: groupTables({ ...d, teams, games, results, order }), teams };
}

/** Goals of every player over all matchdays. */
export function overallScorers(earlier: readonly Matchday[], now: readonly Scorer[]): Scorer[] {
  const sum = new Map<string, Scorer>();
  // The newest name and number win.
  for (const s of [...now, ...[...earlier].reverse().flatMap((day) => day.scorers ?? [])]) {
    const known = sum.get(s.key);
    sum.set(s.key, known ? { ...known, goals: known.goals + s.goals } : { ...s });
  }
  return [...sum.values()].sort((a, b) => b.goals - a.goals || a.name.localeCompare(b.name));
}
