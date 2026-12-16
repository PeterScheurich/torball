// The digital protocol: the state of a game is never stored, it is calculated from its events. Used
// live by the recording page and the referee display, and for results and standings everywhere.
// Every check is a hint; nothing is ever blocked (spec 22.3).
import type { ConfirmationDoc, EventDoc, ResultDoc, Side } from "./documents.ts";
import type { Rules } from "./rules.ts";

/** Events in protocol order (ids are sortable HLC stamps). */
export const inOrder = <T extends { _id: string }>(events: readonly T[]) => [...events].sort((a, b) => (a._id < b._id ? -1 : a._id > b._id ? 1 : 0));

const stampOf = (id: string) => id.split(":").pop() ?? "";
/** The device that recorded an event (part of the stamp in its id). */
export const deviceOf = (id: string) => stampOf(id).split("-").slice(2).join("-");
export const otherSide = (s: Side): Side => (s === "A" ? "B" : "A");

/**
 * Ids of events that no longer count: struck out by an UNDO, or replaced by a corrected event. An
 * UNDO of an UNDO lets the event count again. Striking out a replacement strikes out the whole entry;
 * the replaced original does not come back. Of two replacements of one event (two devices corrected
 * it offline) only the newest counts.
 */
export function annulledIds(events: readonly EventDoc[]): Set<string> {
  const undos = new Map<string, EventDoc[]>();
  const replacement = new Map<string, string>();
  for (const e of events) {
    if (!e.corrects) continue;
    if (e.type === "UNDO") undos.set(e.corrects, [...(undos.get(e.corrects) ?? []), e]);
    else if ((replacement.get(e.corrects) ?? "") < e._id) replacement.set(e.corrects, e._id);
  }
  // An UNDO always comes after its target, so this cannot run in a circle.
  const undone = (id: string): boolean => (undos.get(id) ?? []).some((u) => u._id > id && !undone(u._id));
  return new Set(
    events.filter((e) => undone(e._id) || replacement.has(e._id) || (e.corrects && e.type !== "UNDO" && replacement.get(e.corrects) !== e._id)).map((e) => e._id),
  );
}

/** Events that count, in order. A replacement stands where the replaced event stood. */
export function effectiveEvents(events: readonly EventDoc[]): EventDoc[] {
  const annulled = annulledIds(events);
  const byId = new Map(events.map((e) => [e._id, e]));
  const place = (e: EventDoc): string => {
    let at = e;
    for (let i = 0; at.corrects && i < 50; i++) {
      const before = byId.get(at.corrects);
      if (!before) break;
      at = before;
    }
    return at._id;
  };
  return events
    .filter((e) => e.type !== "UNDO" && !annulled.has(e._id))
    .map((e) => ({ e, at: place(e) }))
    .sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : 0))
    .map((x) => x.e);
}

/** The newest event that can still be undone. */
export function lastUndoable(events: readonly EventDoc[]): EventDoc | undefined {
  const eff = effectiveEvents(events);
  return eff[eff.length - 1];
}

/** "1".."4" halves, V1/V2 overtime, FW shoot-out. */
export type Period = "1" | "2" | "3" | "4" | "V1" | "V2" | "FW";
export const OVERTIME_SECONDS = 120;
export const EIGHT_SECONDS = 8000;

/** The 8-second rule: who has to throw by when. Without `side` the ball is still on its way. */
export interface Deadline {
  kind: "throw" | "control" | "S" | "P";
  side?: Side;
  since: number;
}

export interface Hint {
  id: "lineupMissing" | "lineupIncomplete" | "thirdThrow" | "tooManyThrows" | "penaltyDue" | "timeouts" | "substitutions" | "goalDifference" | "silverGoal" | "undecided";
  side?: Side;
  n?: number;
}

type PerSide<T> = Record<Side, T>;

export interface ProtocolState {
  goals: PerSide<number>;
  period: Period;
  running: boolean;
  /** Seconds played in this period before the clock last started. */
  played: number;
  /** When the clock last started (ms), while it runs. */
  runningSince?: number;
  fouls: PerSide<number>;
  /** Used in the current period. */
  timeouts: PerSide<number>;
  substitutions: PerSide<number>;
  /** Who threw last for this team and how often in a row. */
  throws: PerSide<{ player?: string; count: number }>;
  court: PerSide<string[]>;
  /** Runs also while the clock stands for S and P; see `deadlineRuns`. */
  deadline?: Deadline;
  /** The last event is a throw a goal can still be added to. */
  openThrow?: EventDoc;
  /** The time-out going on. `side` is missing for a technical one, which has no limit. */
  timeout?: { side?: Side; since: number };
  begun: boolean;
  started: boolean;
  paused: boolean;
  ended: boolean;
  /** Signed and closed by the person recording. */
  closed: boolean;
  confirmed?: ConfirmationDoc;
  ruling?: ConfirmationDoc;
  swapped: boolean;
  recorder?: string;
  signedBy?: string;
  hints: Hint[];
}

type ProtocolRules = Pick<Rules, "halves" | "sideChange" | "timeoutsPerHalf" | "substitutionsPerHalf" | "goalDiffStop" | "goalDiffLimit" | "overtime" | "silverGoal">;

export function protocolState(events: readonly EventDoc[], rules: ProtocolRules, confirmations: readonly ConfirmationDoc[] = []): ProtocolState {
  const s: ProtocolState = {
    goals: { A: 0, B: 0 },
    period: "1",
    running: false,
    played: 0,
    fouls: { A: 0, B: 0 },
    timeouts: { A: 0, B: 0 },
    substitutions: { A: 0, B: 0 },
    throws: { A: { count: 0 }, B: { count: 0 } },
    court: { A: [], B: [] },
    begun: false,
    started: false,
    paused: false,
    ended: false,
    closed: false,
    swapped: false,
    hints: [],
  };
  let silver = false;

  const stop = (e: EventDoc) => {
    // The recorded clock wins over a calculation across two devices' clocks.
    if (s.running) s.played = e.clock ?? s.played + Math.max(0, (e.time - (s.runningSince ?? e.time)) / 1000);
    s.running = false;
    s.runningSince = undefined;
  };
  const nextPeriod = (p: Period) => {
    s.period = p;
    s.played = 0;
    // Time-outs and substitutions are counted per half; fouls and throws go on (spec 6.3-6.6).
    s.timeouts = { A: 0, B: 0 };
    s.substitutions = { A: 0, B: 0 };
    s.deadline = undefined;
  };
  const thrown = (e: EventDoc) => {
    const t = s.throws[e.side!];
    s.throws[e.side!] = e.player && t.player === e.player ? { player: e.player, count: t.count + 1 } : { player: e.player, count: 1 };
  };

  // The lead's decisions take their place between the events: closing again after "reopen" counts.
  const stream = [...effectiveEvents(events).map((e) => ({ at: stampOf(e._id), e })), ...confirmations.map((c) => ({ at: stampOf(c._id), c }))].sort((x, y) =>
    x.at < y.at ? -1 : x.at > y.at ? 1 : 0,
  ) as { at: string; e?: EventDoc; c?: ConfirmationDoc }[];

  for (const { e, c } of stream) {
    if (c) {
      if (c.kind === "confirm") s.confirmed = c;
      else if (c.kind === "ruling") s.ruling = c;
      else {
        s.closed = false;
        s.confirmed = undefined;
        s.ruling = undefined;
      }
      continue;
    }
    if (!e || s.closed) continue;
    s.begun = true;
    const side = e.side;
    if (e.type !== "STOP" && e.type !== "SWAP") s.openThrow = undefined;
    if (e.type === "GO" || e.type === "B" || e.type === "OT" || e.type === "END") s.timeout = undefined;
    switch (e.type) {
      case "START":
      case "HANDOVER":
        s.recorder = e.name;
        break;
      case "LINEUP":
        if (side) s.court[side] = (e.players ?? []).slice(0, 3);
        break;
      case "GO":
        // Already running (a stop in between was struck out): it simply goes on.
        if (!s.running) {
          s.played = e.clock ?? s.played;
          s.running = true;
          s.runningSince = e.time;
        }
        s.started = true;
        s.paused = false;
        if (s.deadline?.kind === "S" || s.deadline?.kind === "P") s.deadline = undefined;
        break;
      case "STOP":
        stop(e);
        break;
      case "B":
        stop(e);
        s.paused = true;
        if (Number(s.period) < rules.halves) {
          nextPeriod(String(Number(s.period) + 1) as Period);
          if (rules.sideChange) s.swapped = !s.swapped;
        }
        break;
      case "OT":
        stop(e);
        s.paused = true;
        nextPeriod(s.period === "V1" ? "V2" : "V1");
        break;
      case "W":
      case "FW":
        if (!side) break;
        if (e.type === "FW") {
          stop(e);
          if (s.period !== "FW") nextPeriod("FW");
        } else {
          thrown(e);
          s.deadline = { kind: "throw", since: e.time };
        }
        s.openThrow = e;
        break;
      case "K":
        if (side) s.deadline = { kind: "control", side, since: e.time };
        break;
      case "G":
        if (!side) break;
        s.goals[e.ownGoal ? otherSide(side) : side]++;
        if (!e.ownGoal && !e.throwId) thrown(e);
        if (s.period === "V1") silver = true;
        s.deadline = undefined;
        break;
      case "F":
        if (side) s.fouls[side]++;
        break;
      case "S":
      case "P":
        if (!side) break;
        if (e.type === "P" && s.fouls[side] >= 3) s.fouls[side] = 0;
        // The thrower gets the ball directly, so the eight seconds start at once (spec, 28.08.2026).
        s.deadline = { kind: e.type, side: otherSide(side), since: e.time };
        break;
      case "T":
        if (!side) break;
        s.timeouts[side]++;
        s.timeout = { side, since: e.time };
        break;
      case "TT":
        s.timeout = { since: e.time };
        break;
      case "E":
        if (!side) break;
        // Unlimited and not counted before the game and at half-time (spec 6.6).
        if (s.started && !s.paused) s.substitutions[side]++;
        if (e.player && s.court[side].length) s.court[side] = [...s.court[side].filter((id) => id !== e.playerOut), e.player].slice(0, 3);
        break;
      case "SWAP":
        s.swapped = !s.swapped;
        break;
      case "END":
        stop(e);
        s.ended = true;
        s.deadline = undefined;
        break;
      case "FIN":
        s.closed = true;
        s.signedBy = e.name;
        break;
      default:
        break;
    }
  }

  const tied = s.goals.A === s.goals.B;
  for (const side of ["A", "B"] as const) {
    const add = (id: Hint["id"], n?: number) => s.hints.push({ id, side, ...(n === undefined ? {} : { n }) });
    const on = s.court[side].length;
    if (!s.ended && on !== 3) add(on ? "lineupIncomplete" : "lineupMissing", on || undefined);
    const throws = s.throws[side].count;
    if (throws === 3) add("thirdThrow");
    if (throws > 3) add("tooManyThrows", throws);
    if (s.fouls[side] >= 3) add("penaltyDue");
    if (s.timeouts[side] > rules.timeoutsPerHalf) add("timeouts", s.timeouts[side]);
    if (s.substitutions[side] > rules.substitutionsPerHalf) add("substitutions", s.substitutions[side]);
  }
  if (!s.ended && rules.goalDiffStop && Math.abs(s.goals.A - s.goals.B) >= rules.goalDiffLimit) s.hints.push({ id: "goalDifference", n: rules.goalDiffLimit });
  if (!s.ended && rules.silverGoal && silver && !tied && s.period === "V2") s.hints.push({ id: "silverGoal" });
  if (s.ended && !s.closed && tied && rules.overtime && s.period !== "FW") s.hints.push({ id: "undecided" });
  return s;
}

/** Seconds played in the current period at the moment `now` (ms). */
export const playedSeconds = (s: Pick<ProtocolState, "played" | "running" | "runningSince">, now: number) =>
  s.played + (s.running && s.runningSince !== undefined ? Math.max(0, (now - s.runningSince) / 1000) : 0);

/** Length of the period in seconds; a shoot-out has none. */
export const periodSeconds = (period: Period, rules: Pick<Rules, "halfMinutes">) =>
  period === "FW" ? undefined : period === "V1" || period === "V2" ? OVERTIME_SECONDS : rules.halfMinutes * 60;

/**
 * The deadline to show now, with the seconds left. After a throw or with the ball under control it
 * only runs while the clock runs; for a free throw or penalty also while it stands.
 */
export function deadlineNow(s: Pick<ProtocolState, "deadline" | "running">, now: number): (Deadline & { left: number }) | undefined {
  const d = s.deadline;
  if (!d || (!s.running && d.kind !== "S" && d.kind !== "P")) return undefined;
  return { ...d, left: Math.max(0, Math.ceil((EIGHT_SECONDS - Math.max(0, now - d.since)) / 1000)) };
}

export type GameResult = Pick<ResultDoc, "gameId" | "a" | "b" | "noShow" | "final"> & {
  /** Calculated from the protocol; not to be edited as a result. */
  fromProtocol?: boolean;
  /** The game is still going on. */
  live?: boolean;
};

/** The result a protocol gives, once there is something to say (0:0 only counts after the end). */
export function protocolResult(gameId: string, s: ProtocolState, rules: Pick<Rules, "confirmProtocol">): GameResult | undefined {
  if (s.ruling?.a !== undefined && s.ruling.b !== undefined) return { gameId, a: s.ruling.a, b: s.ruling.b, final: true, fromProtocol: true };
  if (!s.started || (!s.ended && s.goals.A + s.goals.B === 0)) return undefined;
  const final = s.closed && (!rules.confirmProtocol || !!s.confirmed);
  return { gameId, a: s.goals.A, b: s.goals.B, fromProtocol: true, ...(final ? { final } : {}), ...(s.ended ? {} : { live: true }) };
}

/** All results of a tournament by game: from the protocol where a game was started there, else as entered. */
export function gameResults(d: { rules: Rules; entered: Iterable<ResultDoc>; events: readonly EventDoc[]; confirmations: readonly ConfirmationDoc[] }): Map<string, GameResult> {
  const out = new Map<string, GameResult>();
  for (const r of d.entered) out.set(r.gameId, r);
  const byGame = <T extends { gameId: string }>(list: readonly T[]) => {
    const m = new Map<string, T[]>();
    for (const x of list) (m.get(x.gameId) ?? m.set(x.gameId, []).get(x.gameId)!).push(x);
    return m;
  };
  const confirmations = byGame(d.confirmations);
  const events = byGame(d.events);
  for (const gameId of new Set([...events.keys(), ...confirmations.keys()])) {
    const s = protocolState(events.get(gameId) ?? [], d.rules, confirmations.get(gameId));
    if (!s.started && !s.ruling) continue;
    const r = protocolResult(gameId, s, d.rules);
    if (r) out.set(gameId, r);
    else out.delete(gameId);
  }
  return out;
}

/**
 * Games that have begun: a result or a protocol (also one at 0:0, which has no result yet). Their
 * place in the schedule, their teams and everything the tournament is built on stay as they are.
 */
export function begunGames(results: ReadonlyMap<string, unknown>, events: readonly EventDoc[]): Set<string> {
  return new Set([...results.keys(), ...effectiveEvents(events).map((e) => e.gameId)]);
}

/** Goals per player over all given games (spec 9.3: own goals do not count, penalties do). */
export function scorers(events: readonly EventDoc[]): { player: string; goals: number }[] {
  const goals = new Map<string, number>();
  const games = new Map<string, EventDoc[]>();
  for (const e of events) games.set(e.gameId, [...(games.get(e.gameId) ?? []), e]);
  for (const list of games.values())
    for (const e of effectiveEvents(list)) if (e.type === "G" && e.player && !e.ownGoal) goals.set(e.player, (goals.get(e.player) ?? 0) + 1);
  return [...goals].map(([player, n]) => ({ player, goals: n })).sort((a, b) => b.goals - a.goals);
}
