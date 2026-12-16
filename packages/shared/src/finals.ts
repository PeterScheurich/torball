// The mode of a tournament: groups and the games after them. A final game names where its teams come FROM
// (a place in a group, the winner or loser of another game, or a fixed team). Who that is gets
// calculated from the results on every device, so there is no step "create the final round" that
// could be forgotten, done twice or need a connection. Ported from the first version's
// turniermodus.ts (pairings decided 31.10.2026).
import type { EventDoc, GameDoc, ResultDoc, Side, TeamDoc } from "./documents.ts";
import { annulledIds, type GameResult } from "./protocol.ts";
import type { Rules } from "./rules.ts";
import { pairings, type Pairing } from "./schedule.ts";
import { standings, type StandingRow, type Tie } from "./standings.ts";

export const GROUPS = ["A", "B", "C", "D"] as const;
export type Group = (typeof GROUPS)[number];

/** Where a side of a final game comes from. `group` is missing if there is only one table. */
export type Source = { place: number; group?: Group } | { winner: string } | { loser: string } | { team: string };

export interface FinalDef {
  /** Built ones: QF1..4, SF1..2, F, P3, P5, ... (their names are translated); own ones: anything else. */
  key: string;
  /** Own name; missing: the usual name for the key. */
  name?: string;
  a: Source;
  b: Source;
  /** The winner takes this place, the loser the next one. */
  decides?: number;
}

export const FINAL_SIZES = [0, 2, 4, 6, 8] as const;

/** Stored as setting:mode. */
export interface ModeSettings {
  groups: 1 | 2 | 3 | 4;
  /** Teams in the knockout games, 0 = none. Built for one or two groups. */
  finals: (typeof FINAL_SIZES)[number];
  third: boolean;
  /** Games for the places below the knockout games. */
  placement: boolean;
  /** Groups that play all their games on one field. Belongs to this tournament, not to a template. */
  groupFields?: Partial<Record<Group, number>>;
  /**
   * With several fields: the game for place 3 and then the final close the tournament, one after the
   * other on this field. 0: both at the same time. Missing: field 1. Also not part of a template.
   */
  finalField?: number;
  /** Own pairings instead of the built ones. */
  games?: FinalDef[];
}

/** Everybody against everybody, the table decides. The same as the preset "table". */
export const DEFAULT_MODE: ModeSettings = { groups: 1, finals: 0, third: false, placement: false };

/** Decisions of the lead where the standings leave a tie: team ids in order, by group ("" = one table). */
export type TieOrder = Record<string, string[]>;

export type ModeHint =
  | { id: "noGroup"; teams: string[] }
  | { id: "smallGroup"; group: Group; count: number }
  | { id: "unequal" }
  | { id: "tooFew"; finals: number }
  | { id: "noOpponent"; place: number; group?: Group }
  | { id: "noPlace"; place: number; group?: Group }
  | { id: "ownNeeded" }
  | { id: "broken"; key: string };

type Grouped = Pick<TeamDoc, "_id" | "group">;

/** The teams of each table, in the order A, B, ... One table: everybody, whatever their group says. */
export function teamsByGroup<T extends Grouped>(teams: readonly T[], groups: number): { group?: Group; teams: T[] }[] {
  if (groups <= 1) return [{ teams: [...teams] }];
  return GROUPS.slice(0, groups).map((group) => ({ group, teams: teams.filter((x) => x.group === group) }));
}

/** Who plays whom before the final games: everybody within their group. */
export function groupPairings(teams: readonly TeamDoc[], groups: number, mode: Rules["mode"], stateDerbies = false, fields: ModeSettings["groupFields"] = {}): Pairing[] {
  return teamsByGroup(teams, groups).flatMap((g) =>
    pairings(g.teams.map((x) => ({ id: x._id, clubId: x.clubId, clubName: x.clubName, state: x.state })), mode, stateDerbies).map((p) =>
      g.group && fields[g.group] ? { ...p, field: fields[g.group]! } : p,
    ),
  );
}

/** The final games for these settings and group sizes, in playing order. */
export function buildFinals(mode: ModeSettings, sizes: readonly number[]): FinalDef[] {
  if (mode.games) return mode.games;
  if (mode.groups > 2) return [];
  const two = mode.groups === 2;
  const n = mode.finals;
  const [a = 0, b = 0] = sizes;
  const out: FinalDef[] = [];
  // n-th best of the group; with one table the same seed as a plain place.
  const A = (place: number): Source => (two ? { place, group: "A" } : { place });
  const B = (place: number): Source => (two ? { place, group: "B" } : { place });
  const game = (key: string, x: Source, y: Source, decides?: number) => out.push({ key, a: x, b: y, ...(decides ? { decides } : {}) });

  if (mode.placement) {
    const places: [number, Source, Source][] = [];
    // Only complete pairs; whoever is left over keeps the place from the table.
    if (two) for (let r = n / 2 + 1; r <= Math.min(a, b); r++) places.push([2 * r - 1, A(r), B(r)]);
    else if (n > 0) for (let r = n + 1; r + 1 <= a; r += 2) places.push([r, A(r), A(r + 1)]);
    for (const [place, x, y] of places.reverse()) game(`P${place}`, x, y, place);
  }
  if (n === 8) {
    game("QF1", A(1), two ? B(4) : A(8));
    game("QF2", two ? A(2) : A(4), two ? B(3) : A(5));
    game("QF3", two ? B(1) : A(2), two ? A(4) : A(7));
    game("QF4", two ? B(2) : A(3), two ? A(3) : A(6));
    game("SF1", { winner: "QF1" }, { winner: "QF2" });
    game("SF2", { winner: "QF3" }, { winner: "QF4" });
  } else if (n === 6) {
    game("QF1", two ? A(2) : A(3), two ? B(3) : A(6));
    game("QF2", two ? B(2) : A(4), two ? A(3) : A(5));
    game("SF1", A(1), { winner: two ? "QF1" : "QF2" });
    game("SF2", two ? B(1) : A(2), { winner: two ? "QF2" : "QF1" });
  } else if (n === 4) {
    game("SF1", A(1), two ? B(2) : A(4));
    game("SF2", two ? B(1) : A(2), two ? A(2) : A(3));
  }
  if (n >= 4) {
    if (mode.third) game("P3", { loser: "SF1" }, { loser: "SF2" }, 3);
    game("F", { winner: "SF1" }, { winner: "SF2" }, 1);
  } else if (n === 2) game("F", A(1), two ? B(1) : A(2), 1);
  return out;
}

const before = (s: Source) => ("winner" in s ? s.winner : "loser" in s ? s.loser : undefined);

/** How many rounds lie between a game and the tables; undefined: it waits for itself or for a game that does not exist. */
export function depth(defs: readonly FinalDef[], key: string, seen: readonly string[] = []): number | undefined {
  const def = defs.find((d) => d.key === key);
  if (!def || seen.includes(key)) return undefined;
  let deepest = 0;
  for (const s of [def.a, def.b]) {
    const from = before(s);
    if (from === undefined) continue;
    const d = depth(defs, from, [...seen, key]);
    if (d === undefined) return undefined;
    deepest = Math.max(deepest, d + 1);
  }
  return deepest;
}

/** Worth knowing about the mode. Nothing is blocked. */
export function modeHints(mode: ModeSettings, teams: readonly (Grouped & { name: string })[]): ModeHint[] {
  const out: ModeHint[] = [];
  const tables = teamsByGroup(teams, mode.groups);
  const sizes = tables.map((x) => x.teams.length);
  if (mode.groups > 1) {
    const without = teams.filter((x) => !tables.some((g) => g.group === x.group));
    if (without.length) out.push({ id: "noGroup", teams: without.map((x) => x.name) });
    for (const g of tables) if (g.teams.length < 2) out.push({ id: "smallGroup", group: g.group!, count: g.teams.length });
    if (new Set(sizes).size > 1 && Math.min(...sizes) >= 2) out.push({ id: "unequal" });
  }
  const defs = buildFinals(mode, sizes);
  if (mode.games) {
    for (const d of defs) if (depth(defs, d.key) === undefined || JSON.stringify(d.a) === JSON.stringify(d.b)) out.push({ id: "broken", key: d.key });
    // A place that no team can take: the game would wait for it forever.
    const missing = new Set<string>();
    for (const s of defs.flatMap((d) => [d.a, d.b])) {
      if (!("place" in s)) continue;
      const size = tables.find((x) => x.group === s.group)?.teams.length ?? 0;
      if (size < 2 || s.place <= size || missing.has(`${s.group}${s.place}`)) continue;
      missing.add(`${s.group}${s.place}`);
      out.push({ id: "noPlace", place: s.place, group: s.group });
    }
    return out;
  }
  if (mode.groups > 2) return [...out, { id: "ownNeeded" }];
  const [a = 0, b = 0] = sizes;
  if (mode.groups === 2 ? mode.finals / 2 > Math.min(a, b) : mode.finals > a) out.push({ id: "tooFew", finals: mode.finals });
  else if (mode.placement && mode.groups === 2) {
    for (let r = Math.min(a, b) + 1; r <= Math.max(a, b); r++) out.push({ id: "noOpponent", place: r, group: a > b ? "A" : "B" });
  } else if (mode.placement && mode.finals > 0 && (a - mode.finals) % 2 === 1) out.push({ id: "noOpponent", place: a });
  return out;
}

/** A slot and field for every final game: after the games it waits for, on the first free field. */
/** The game for place 3 and the final, if no other game needs to know who won them. */
const closing = (defs: readonly FinalDef[]) =>
  [3, 1].flatMap((place) => defs.filter((d) => d.decides === place && !defs.some((x) => before(x.a) === d.key || before(x.b) === d.key)));

export function placeFinals(defs: readonly FinalDef[], firstSlot: number, fields: number, finalField = 1): { def: FinalDef; slot: number; field: number }[] {
  const last = fields > 1 && finalField > 0 ? closing(defs) : [];
  const out = placeParallel(defs.filter((d) => !last.includes(d)), firstSlot, fields);
  const free = Math.max(firstSlot - 1, ...out.map((x) => x.slot)) + 1;
  return [...out, ...last.map((def, i) => ({ def, slot: free + i, field: Math.min(finalField, fields) }))];
}

/** True if the closing games lie elsewhere than set: planned before the setting or the number of fields changed. */
export function closingMisplaced(games: readonly Pick<GameDoc, "final" | "slot" | "field">[], fields: number, finalField = 1): boolean {
  const defs = games.flatMap((g) => (g.final ? [g.final] : []));
  const [third, final] = [3, 1].map((place) => games.find((g) => g.final && closing(defs).includes(g.final) && g.final.decides === place));
  if (fields < 2 || !final) return false;
  if (finalField === 0) {
    const plan = placeFinals(defs, 0, fields, 0);
    const slot = (g?: { final?: FinalDef }) => plan.find((x) => x.def === g?.final)?.slot;
    return !!third && third.slot !== final.slot && slot(third) === slot(final);
  }
  const field = Math.min(finalField, fields);
  return games.some((g) => g !== final && g.slot === final.slot) || [third, final].some((g) => g && (g.field ?? 1) !== field);
}

function placeParallel(defs: readonly FinalDef[], firstSlot: number, fields: number): { def: FinalDef; slot: number; field: number }[] {
  const order = defs.map((def, i) => ({ def, i, d: depth(defs, def.key) ?? defs.length })).sort((x, y) => x.d - y.d || x.i - y.i);
  const slotOf = new Map<string, number>();
  const used = new Map<number, number>();
  return order.map(({ def }) => {
    const waits = [def.a, def.b].map((s) => slotOf.get(before(s) ?? "") ?? firstSlot - 1);
    let slot = Math.max(firstSlot - 1, ...waits) + 1;
    while ((used.get(slot) ?? 0) >= fields) slot++;
    const field = (used.get(slot) ?? 0) + 1;
    used.set(slot, field);
    slotOf.set(def.key, slot);
    return { def, slot, field };
  });
}

/** True if the final games in the schedule are no longer the ones the mode asks for. Which side is A does not matter. */
export function finalsOutdated(defs: readonly FinalDef[], games: readonly Pick<GameDoc, "final">[]): boolean {
  const text = (list: readonly FinalDef[]) =>
    list.map((d) => [d.key, d.name, d.decides, ...[d.a, d.b].map((s) => Object.entries(s).sort().flat().join("=")).sort()].join("|")).sort().join("\n");
  return text(defs) !== text(games.flatMap((g) => (g.final ? [g.final] : [])));
}

export interface GroupTable {
  group?: Group;
  rows: StandingRow[];
  ties: Tie[];
  /** The lead's order counts: without it there would be a tie. */
  decided: boolean;
  /** Every game of the group has been played. */
  complete: boolean;
}

interface TableInput {
  rules: Rules;
  groups: number;
  teams: readonly Grouped[];
  games: readonly Pick<GameDoc, "_id" | "teamA" | "teamB" | "final">[];
  results: ReadonlyMap<string, GameResult>;
  order?: TieOrder;
}

/** The tables; final games never count. */
export function groupTables(d: TableInput): GroupTable[] {
  return teamsByGroup(d.teams, d.groups).map(({ group, teams }) => {
    const members = new Set(teams.map((x) => x._id));
    const games = d.games.filter((g) => !g.final && members.has(g.teamA) && members.has(g.teamB));
    const counted = games.flatMap((g) => {
      const r = d.results.get(g._id);
      return r ? [{ teamA: g.teamA, teamB: g.teamB, a: r.a, b: r.b, noShow: r.noShow }] : [];
    });
    const order = d.order?.[group ?? ""] ?? [];
    const { rows, ties } = standings(d.rules, [...members], counted, order);
    const decided = order.length > 0 && standings(d.rules, [...members], counted).ties.some((tie) => tie.teamIds.some((id) => order.includes(id)));
    const complete = games.length > 0 && games.every((g) => d.results.has(g._id) && !d.results.get(g._id)!.live);
    return { group, rows, ties, decided, complete };
  });
}

/** Who won a final game, if that is settled. After a draw the lead says who goes on. */
export function finalWinner(g: Pick<GameDoc, "winner">, r: GameResult | undefined): Side | undefined {
  if (!r || r.live) return undefined;
  return r.a > r.b ? "A" : r.b > r.a ? "B" : g.winner;
}

/**
 * The games with the teams of the final games filled in as far as they are known ("" = still open).
 * Once a final game was played or its protocol begun, its teams stay the ones that were on court,
 * even if a correction in the group would now give others; such games are listed in `conflicts`.
 */
export function resolveGames<T extends Pick<GameDoc, "_id" | "teamA" | "teamB" | "final" | "winner">>(
  d: Omit<TableInput, "games"> & { games: readonly T[]; entered?: Iterable<ResultDoc>; events?: readonly EventDoc[] },
): { games: T[]; conflicts: Set<string> } {
  const conflicts = new Set<string>();
  if (!d.games.some((g) => g.final)) return { games: [...d.games], conflicts };
  const tables = groupTables(d);
  const played = new Map<string, readonly [string, string]>();
  for (const r of d.entered ?? []) if (r.teams) played.set(r.gameId, r.teams);
  const starts = (d.events ?? []).filter((e) => e.type === "START" && e.teams);
  for (const e of starts) if (!annulledIds(d.events!.filter((x) => x.gameId === e.gameId)).has(e._id)) played.set(e.gameId, e.teams!);

  const byKey = new Map(d.games.flatMap((g) => (g.final ? [[g.final.key, g] as const] : [])));
  const done = new Map<string, readonly [string, string]>();
  function teamsOf(g: T, seen: readonly string[]): readonly [string, string] {
    const known = done.get(g._id);
    if (known) return known;
    const derived = [from(g.final!.a, [...seen, g._id]), from(g.final!.b, [...seen, g._id])] as const;
    const fixed = played.get(g._id);
    if (fixed && derived[0] && derived[1] && (fixed[0] !== derived[0] || fixed[1] !== derived[1])) conflicts.add(g._id);
    done.set(g._id, fixed ?? derived);
    return fixed ?? derived;
  }
  function from(s: Source, seen: readonly string[]): string {
    if ("team" in s) return d.teams.some((x) => x._id === s.team) ? s.team : "";
    if ("place" in s) {
      const table = tables.find((x) => x.group === s.group);
      if (!table?.complete || table.ties.some((tie) => tie.fromPlace <= s.place && s.place <= tie.toPlace)) return "";
      return table.rows[s.place - 1]?.teamId ?? "";
    }
    const g = byKey.get(before(s)!);
    if (!g || seen.includes(g._id)) return "";
    const side = finalWinner(g, d.results.get(g._id));
    if (!side) return "";
    const [a, b] = teamsOf(g, seen);
    return (side === "A") === "winner" in s ? a : b;
  }
  const games = d.games.map((g) => {
    if (!g.final) return g;
    const [teamA, teamB] = teamsOf(g, []);
    return { ...g, teamA, teamB };
  });
  return { games, conflicts };
}

/** The final places that are settled, from the games that decide a place. */
export function finalRanking(games: readonly Pick<GameDoc, "_id" | "teamA" | "teamB" | "final" | "winner">[], results: ReadonlyMap<string, GameResult>): { place: number; teamId: string }[] {
  return games
    .flatMap((g) => {
      const side = g.final?.decides && finalWinner(g, results.get(g._id));
      if (!side || !g.teamA || !g.teamB) return [];
      const [first, second] = side === "A" ? [g.teamA, g.teamB] : [g.teamB, g.teamA];
      return [{ place: g.final!.decides!, teamId: first }, { place: g.final!.decides! + 1, teamId: second }];
    })
    .sort((x, y) => x.place - y.place);
}

/** Settings from outside (a stored template) with only known fields, or undefined if they make no sense. */
export function cleanMode(input: unknown): ModeSettings | undefined {
  const m = input as ModeSettings;
  if (typeof m !== "object" || m === null || ![1, 2, 3, 4].includes(m.groups) || !FINAL_SIZES.includes(m.finals)) return undefined;
  const out: ModeSettings = { groups: m.groups, finals: m.finals, third: m.third === true, placement: m.placement === true };
  if (m.games === undefined) return out;
  if (!Array.isArray(m.games) || m.games.length > 60) return undefined;
  const text = (v: unknown, max: number) => typeof v === "string" && v.length > 0 && v.length <= max;
  const source = (s: Source): Source | undefined => {
    if (typeof s !== "object" || s === null) return undefined;
    if ("place" in s) return Number.isInteger(s.place) && s.place > 0 && s.place < 100 ? { place: s.place, ...(GROUPS.includes(s.group!) ? { group: s.group } : {}) } : undefined;
    if ("winner" in s) return text(s.winner, 60) ? { winner: s.winner } : undefined;
    if ("loser" in s) return text(s.loser, 60) ? { loser: s.loser } : undefined;
    return undefined;
  };
  out.games = [];
  for (const g of m.games) {
    const a = source(g?.a);
    const b = source(g?.b);
    if (!a || !b || !text(g.key, 60)) return undefined;
    out.games.push({ key: g.key, a, b, ...(text(g.name, 80) ? { name: g.name } : {}), ...(Number.isInteger(g.decides) && g.decides! > 0 && g.decides! < 100 ? { decides: g.decides } : {}) });
  }
  return out;
}
