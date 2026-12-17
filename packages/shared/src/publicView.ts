// What people without any access see. Everything is built up from a list of allowed fields: a new
// field in a document is NOT public until it is named here. Referees and classifications never are.
import type { ConfirmationDoc, EventDoc, GameDoc, PlayerDoc, ResultDoc, SettingDoc, TeamDoc, TournamentDoc } from "./documents.ts";
import { ids } from "./documents.ts";
import type { Competition, Matchday } from "./competition.ts";
import { resolveGames, type ModeSettings, type TieOrder } from "./finals.ts";
import { inTeamOrder } from "./names.ts";
import { moduleOn, type ModuleSettings } from "./modules.ts";
import { gameResults, scorers, type GameResult } from "./protocol.ts";
import { withDefaults, type Rules } from "./rules.ts";

/** What the lead can release, each part on its own (setting:public). Nothing is public by default. */
export const PUBLIC_PARTS = ["info", "schedule", "results", "rules", "scorers", "overall"] as const;
export type PublicPart = (typeof PUBLIC_PARTS)[number];
export type PublicSettings = Partial<Record<PublicPart, boolean>>;

export interface Scorer {
  key: string;
  name: string;
  number?: number;
  teamId: string;
  goals: number;
}

export interface PublicView {
  id: string;
  name: string;
  date?: string;
  closed: boolean;
  parts: PublicPart[];
  info?: Pick<TournamentDoc, "venue" | "address" | "contact" | "notes">;
  teams: Pick<TeamDoc, "_id" | "name" | "state" | "group">[];
  /** Number of groups; missing: one table. */
  groups?: number;
  /** Places decided by the lead after a tie. */
  order?: TieOrder;
  games?: Pick<GameDoc, "_id" | "teamA" | "teamB" | "slot" | "field" | "start" | "final" | "winner">[];
  results?: GameResult[];
  /** The complete rules, or just what the standings need. */
  rules?: Partial<Rules>;
  /** Module "protocol" is on: its rules apply. */
  protocol?: boolean;
  scorers?: Scorer[];
  /** Competition: the matchdays before this one. */
  earlier?: Matchday[];
}

/** What can be released in this tournament; the overall table shows the results of every matchday. */
export function publicParts(modules: ModuleSettings | undefined, competition: Competition | undefined): PublicPart[] {
  return PUBLIC_PARTS.filter((p) => (p !== "scorers" || moduleOn(modules, "protocol")) && (p !== "overall" || !!competition));
}

/** Goals per player with names; a team without a squad has only shirt numbers ("<team>#<n>"). */
export function scorerList(events: readonly EventDoc[], players: readonly PlayerDoc[]): Scorer[] {
  return scorers(events).map(({ player, goals }) => {
    const p = players.find((x) => x._id === player);
    const [teamId = "", number] = player.split("#");
    return p
      ? { key: player, name: [p.firstName, p.lastName].filter(Boolean).join(" "), number: p.number, teamId: p.teamId, goals }
      : { key: player, name: "", number: number === undefined ? undefined : Number(number), teamId, goals };
  });
}

const STANDINGS_RULES = ["pointsWin", "pointsDraw", "pointsLoss", "noShowPenalty", "forfeitScore", "tieBreakers", "fields", "international"] as const;

function pick<T extends object, K extends keyof T>(from: T, keys: readonly K[]): Pick<T, K> {
  return Object.fromEntries(keys.filter((k) => from[k] !== undefined).map((k) => [k, from[k]])) as Pick<T, K>;
}

/** The public view of a tournament from all its documents, or null if nothing is released. */
export function publicView(docs: readonly { _id: string; docType?: string }[]): PublicView | null {
  const of = <T>(type: string) => docs.filter((d) => d.docType === type) as unknown as T[];
  // Id AND type: a document only counts as what it was stored as (security review 2026-12-17).
  const setting = <T>(id: string) => (docs.find((d) => d._id === id && d.docType === "setting") as SettingDoc<T> | undefined)?.value;
  const tournament = docs.find((d) => d._id === ids.tournament && d.docType === "tournament") as TournamentDoc | undefined;
  const released = setting<PublicSettings>(ids.public) ?? {};
  const protocol = moduleOn(setting<ModuleSettings>(ids.modules), "protocol");
  const competition = setting<Competition>(ids.competition);
  const parts = publicParts(setting<ModuleSettings>(ids.modules), competition).filter((p) => released[p] === true && (p !== "overall" || released.results === true));
  if (!tournament || parts.length === 0) return null;
  const on = (p: PublicPart) => parts.includes(p);

  const rules = withDefaults(setting<Partial<Rules>>(ids.rules));
  const events = of<EventDoc>("event");
  const view: PublicView = {
    id: tournament.tournamentId,
    name: tournament.name,
    date: tournament.date,
    closed: !!tournament.closedAt,
    parts,
    teams: inTeamOrder(of<TeamDoc>("team")).map((x) => pick(x, ["_id", "name", "state", "group"])),
  };
  if (on("info")) view.info = pick(tournament, ["venue", "address", "contact", "notes"]);
  const groups = setting<ModeSettings>(ids.mode)?.groups ?? 1;
  if (groups > 1) view.groups = groups;
  const entered = of<ResultDoc>("result");
  const results = gameResults({ rules, entered, events, confirmations: of<ConfirmationDoc>("confirmation") });
  if (on("schedule") || on("results")) {
    // Who plays in a final game gives results away: filled in only if the results are released.
    const known = on("results") ? { results, entered, events, order: setting<TieOrder>(ids.order) } : { results: new Map() };
    const { games } = resolveGames({ rules, groups, teams: of<TeamDoc>("team"), games: of<GameDoc>("game"), ...known });
    view.games = games.map((g) => pick(g, ["_id", "teamA", "teamB", "slot", "field", "start", "final", ...(on("results") ? (["winner"] as const) : [])]));
  }
  if (on("results")) {
    view.order = setting<TieOrder>(ids.order);
    view.results = [...results.values()].map((r) => pick(r, ["gameId", "a", "b", "noShow", "final", "live"]));
  }
  if (on("rules")) Object.assign(view, { rules, protocol });
  else view.rules = pick(rules, STANDINGS_RULES);
  if (on("overall"))
    view.earlier = competition!.earlier.map((day) => ({
      ...pick(day, ["tournamentId", "name", "date"]),
      teams: day.teams.map((x) => pick(x, ["id", "name"])),
      games: day.games.map((g) => pick(g, ["teamA", "teamB", "a", "b", "noShow"])),
      ...(on("scorers") && day.scorers ? { scorers: day.scorers.map((s) => pick(s, ["key", "name", "number", "teamId", "goals"])) } : {}),
    }));
  if (on("scorers")) view.scorers = scorerList(events, of<PlayerDoc>("player"));
  return view;
}
