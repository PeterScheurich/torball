// Schedule proposal (spec section 8), ported from the first version (backend/src/spielplan).
//
// Pairings: everyone against everyone, once or twice (home/away swapped the second time). Club
// derbies get priority: they are placed early, not left for the end.
//
// Planning: time is divided into slots; per slot at most one game per field. Hard rule as a filter
// (a team plays at most once per slot), "no back-to-back" as a strong preference: a slot only takes
// games whose teams both rested in the previous slot; only if NOTHING fits is a back-to-back game
// placed, with a warning. With one field a back-to-back-free order exists for five or more teams
// (Kneser graph K(n,2) is Hamiltonian for n >= 5) but not for three or four - a single greedy pass
// does not always find it, so several shuffled attempts run and the best is kept.
// The software warns, it never decides: the lead may change any game afterwards.

import type { GameDoc } from "./documents.ts";

export interface PlanTeam {
  id: string;
  clubId?: string;
  clubName?: string;
  state?: string;
}

export interface Pairing {
  teamA: string;
  teamB: string;
  /** 2: same club, 1: same federal state (only if the rules ask for it), 0: anybody else. */
  priority: 0 | 1 | 2;
  /** Only on this field (its group plays there). */
  field?: number;
}

export interface PlannedGame {
  teamA: string;
  teamB: string;
  slot: number;
  /** 1-based. */
  field: number;
  warning?: "back-to-back";
}

const normal = (s?: string) => (s ?? "").trim().toLowerCase();

export const sameClub = (a: { clubId?: string; clubName?: string }, b: { clubId?: string; clubName?: string }) =>
  (!!a.clubId && a.clubId === b.clubId) ||
  (!!normal(a.clubName) && normal(a.clubName) === normal(b.clubName));

export function pairings(teams: readonly PlanTeam[], mode: "single" | "double", stateDerbies = false): Pairing[] {
  const out: Pairing[] = [];
  const rounds = mode === "double" ? 2 : 1;
  for (let round = 1; round <= rounds; round++) {
    const swap = round === 2;
    for (let i = 0; i < teams.length; i++) {
      for (let j = i + 1; j < teams.length; j++) {
        const [home, away] = swap ? [teams[j]!, teams[i]!] : [teams[i]!, teams[j]!];
        const [x, y] = [teams[i]!, teams[j]!];
        const priority = sameClub(x, y) ? 2 : stateDerbies && normal(x.state) && normal(x.state) === normal(y.state) ? 1 : 0;
        out.push({ teamA: home.id, teamB: away.id, priority });
      }
    }
  }
  return out;
}

const ATTEMPTS = 60;

export function planSchedule(pairs: readonly Pairing[], fields: number, random: () => number = Math.random): PlannedGame[] {
  if (fields < 1) throw new Error("at least one field is needed");
  let best: PlannedGame[] | undefined;
  let fewest = Infinity;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const result = attemptPlan(pairs, fields, attempt > 0 ? random : undefined);
    const warnings = result.filter((g) => g.warning).length;
    if (warnings === 0) return result;
    if (warnings < fewest) {
      fewest = warnings;
      best = result;
    }
  }
  return best!;
}

function shuffled<T>(list: T[], random: () => number): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

function attemptPlan(pairs: readonly Pairing[], fields: number, random?: () => number): PlannedGame[] {
  const open = [2, 1, 0].flatMap((priority) => {
    const same = pairs.filter((p) => p.priority === priority);
    return random ? shuffled(same, random) : same;
  });
  const out: PlannedGame[] = [];
  const all = Array.from({ length: fields }, (_, i) => i + 1);
  // A field that is gone by now (fewer fields in the rules) does not count.
  const fixed = (p: Pairing) => (p.field && p.field <= fields ? p.field : undefined);
  const reserved = new Set(pairs.map(fixed));
  const lastSlot = new Map<string, number>();
  const rested = (team: string, slot: number) => {
    const last = lastSlot.get(team);
    return last === undefined || last < slot - 1;
  };

  for (let slot = 0; open.length > 0; slot++) {
    const busy = new Set<string>();
    const used = new Set<number>();
    const fill = (allowBackToBack: boolean) => {
      let placed = 0;
      for (let i = 0; i < open.length && used.size < fields; ) {
        const p = open[i]!;
        const own = fixed(p);
        // Everybody else leaves the fields of those groups free as long as another one is.
        const field = own ? (used.has(own) ? undefined : own) : (all.find((f) => !used.has(f) && !reserved.has(f)) ?? all.find((f) => !used.has(f)));
        const free = !busy.has(p.teamA) && !busy.has(p.teamB);
        const ok = free && (allowBackToBack || (rested(p.teamA, slot) && rested(p.teamB, slot)));
        if (!ok || !field) {
          i++;
          continue;
        }
        out.push({ teamA: p.teamA, teamB: p.teamB, slot, field, ...(allowBackToBack ? { warning: "back-to-back" as const } : {}) });
        used.add(field);
        busy.add(p.teamA);
        busy.add(p.teamB);
        lastSlot.set(p.teamA, slot);
        lastSlot.set(p.teamB, slot);
        open.splice(i, 1);
        placed++;
      }
      return placed;
    };
    // Better an empty field than an avoidable back-to-back game (spec 5.2).
    if (fill(false) === 0 && fill(true) === 0) throw new Error("schedule could not be built");
  }
  return out;
}

/** Game numbers across the whole tournament: by slot, then field. Never stored, always derived. */
export function gameNumbers<T extends { _id: string; slot?: number; field?: number }>(games: readonly T[]): Map<string, number> {
  const sorted = [...games].sort((a, b) => (a.slot ?? 1e9) - (b.slot ?? 1e9) || (a.field ?? 0) - (b.field ?? 0) || a._id.localeCompare(b._id));
  return new Map(sorted.map((g, i) => [g._id, i + 1]));
}

type Plannable = Pick<GameDoc, "_id" | "teamA" | "teamB" | "slot" | "final">;

/** Games that must be over before this one: where its teams come from. */
function waitsFor(g: Plannable, games: readonly Plannable[]): Plannable[] {
  if (!g.final) return [];
  return [g.final.a, g.final.b].flatMap((s) => {
    if ("place" in s) return games.filter((x) => !x.final);
    const key = "winner" in s ? s.winner : "loser" in s ? s.loser : undefined;
    return games.filter((x) => x.final && x.final.key === key);
  });
}

/** Problems of a (possibly hand-edited) schedule: a team twice in a slot, back-to-back games, a final game before its teams are known. */
export function scheduleWarnings(games: readonly Plannable[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (id: string, text: string) => out.set(id, [...(out.get(id) ?? []), text]);
  const bySlot = new Map<number, typeof games>();
  for (const g of games) if (g.slot !== undefined) bySlot.set(g.slot, [...(bySlot.get(g.slot) ?? []), g]);
  for (const [slot, list] of bySlot) {
    for (const g of list) {
      if (waitsFor(g, games).some((x) => (x.slot ?? 0) >= slot)) add(g._id, "too-early");
      for (const team of [g.teamA, g.teamB]) {
        // Final game whose team is still open.
        if (!team) continue;
        if (list.some((o) => o !== g && (o.teamA === team || o.teamB === team))) add(g._id, "same-slot");
        if ((bySlot.get(slot - 1) ?? []).some((o) => o.teamA === team || o.teamB === team)) add(g._id, "back-to-back");
      }
    }
  }
  for (const [id, list] of out) out.set(id, [...new Set(list)]);
  return out;
}

/**
 * Swaps the places (slot and field) of two games. Null if a team would then play twice in the same
 * slot, or a final game would come before the games that decide who plays in it - the rules a
 * hand-made change must not break (spec section 8).
 */
export function swapGames<T extends Plannable & { field?: number }>(
  games: readonly T[],
  first: T,
  second: T,
): [T, T] | null {
  const a = { ...first, slot: second.slot, field: second.field };
  const b = { ...second, slot: first.slot, field: first.field };
  return breaksRules(games, [a, b]) ? null : [a, b];
}

/** True if a changed game clashes with another one of its time, or a final game now comes too early. */
function breaksRules(games: readonly Plannable[], changed: readonly Plannable[]): boolean {
  const now = new Map(changed.map((g) => [g._id, g]));
  const after = games.map((g) => now.get(g._id) ?? g);
  const early = (list: readonly Plannable[]) => [...scheduleWarnings(list).values()].filter((x) => x.includes("too-early")).length;
  return [...scheduleWarnings(after)].some(([id, list]) => now.has(id) && list.includes("same-slot")) || early(after) > early(games);
}

/**
 * Gives a game another number; the games in between move up or down by one. `fixed` games keep
 * their place. Returns the changed games, or null if the number is not free to take or a rule of
 * `swapGames` would be broken.
 */
export function moveToNumber<T extends Plannable & { field?: number }>(games: readonly T[], game: T, number: number, fixed: (g: T) => boolean): T[] | null {
  const numbers = gameNumbers(games);
  const target = games.find((g) => numbers.get(g._id) === number);
  if (!target || fixed(target) || fixed(game)) return null;
  const old = games.filter((g) => !fixed(g)).sort((a, b) => numbers.get(a._id)! - numbers.get(b._id)!);
  const order = old.filter((g) => g !== game);
  order.splice(old.indexOf(target), 0, game);
  const changed = order.flatMap((g, i) => (g === old[i] ? [] : [{ ...g, slot: old[i]!.slot, field: old[i]!.field }]));
  return breaksRules(games, changed) ? null : changed;
}

/** Team A becomes team B and the other way round. In a final game the origins change places too. */
export function swapSides<T extends Pick<GameDoc, "teamA" | "teamB" | "final">>(g: T): T {
  return { ...g, teamA: g.teamB, teamB: g.teamA, ...(g.final ? { final: { ...g.final, a: g.final.b, b: g.final.a } } : {}) };
}

/** Puts a game on another field at the same time. A game that is already there takes its place. */
export function changeField<T extends Pick<GameDoc, "_id" | "slot" | "field">>(games: readonly T[], game: T, field: number): T[] {
  const other = games.find((g) => g._id !== game._id && g.slot === game.slot && (g.field ?? 1) === field);
  return [{ ...game, field }, ...(other ? [{ ...other, field: game.field ?? 1 }] : [])];
}

/**
 * True if the games no longer fit the teams and the mode (a team was added after planning, or the
 * mode changed). Home and away do not matter, only how often each pair meets.
 */
export function scheduleOutdated(
  games: readonly { teamA: string; teamB: string }[],
  wanted: readonly Pairing[],
): boolean {
  const key = (x: { teamA: string; teamB: string }) => [x.teamA, x.teamB].sort().join(" ");
  const list = (xs: readonly { teamA: string; teamB: string }[]) => xs.map(key).sort().join("|");
  return list(games) !== list(wanted);
}

/**
 * True if the games do not lie on the fields as the rules and the groups ask for: planned before a
 * second field was added, for more fields than there are now, or a group away from its field.
 */
export function fieldsOutdated(games: readonly Pick<GameDoc, "teamA" | "teamB" | "field">[], wanted: readonly Pairing[], fields: number): boolean {
  const field = (g: { field?: number }) => g.field ?? 1;
  const count = (xs: readonly { field?: number }[]) => new Set(xs.map(field)).size;
  if (games.length === 0 || wanted.length === 0) return false;
  if (games.some((g) => field(g) > fields)) return true;
  const key = (x: { teamA: string; teamB: string }) => [x.teamA, x.teamB].sort().join(" ");
  const own = new Map(wanted.flatMap((p) => (p.field && p.field <= fields ? [[key(p), p.field] as const] : [])));
  if (games.some((g) => own.has(key(g)) && own.get(key(g)) !== field(g))) return true;
  return count(games) < count(attemptPlan(wanted, fields));
}
