// Tournament rules (stored as setting:rules). Ported from the first version's Turnierregeln, limited
// for now to what scheduling and standings need; the protocol rules follow with the full protocol.

export type TieBreaker = "points" | "goalDifference" | "goalsFor" | "headToHead";

export interface Rules {
  /** Minutes per half (net playing time). */
  halfMinutes: number;
  halves: number;
  halftimeMinutes: number;
  /** Buffer until the next game on the same field (changeover, net time running over). */
  betweenGamesMinutes: number;
  /** First game, "HH:MM", local time of the venue. */
  startTime?: string;
  fields: number;
  /** Everyone plays everyone once ("single") or twice ("double", home/away swapped). */
  mode: "single" | "double";
  pointsWin: number;
  pointsDraw: number;
  pointsLoss: number;
  /** Points deducted from a team that does not turn up (spec 9.2). */
  noShowPenalty: number;
  /** Result entered for a no-show, "winner:loser". */
  forfeitScore: string;
  tieBreakers: TieBreaker[];
  /** Record the exact classification (B1, B2, B3, AB) of every player. Off: only "sighted". */
  classification: boolean;
  maxSighted: number;
  maxPlayers: number;
  singleDigitNumbers: boolean;
  /** International tournament: teams have a country instead of a federal state. */
  international: boolean;
  /** Teams of the same federal state (or country) meet early, after the club derbies. */
  stateDerbies: boolean;
  // --- digital protocol ---
  /** The display turns at half-time, because the teams change sides. */
  sideChange: boolean;
  timeoutsPerHalf: number;
  timeoutSeconds: number;
  substitutionsPerHalf: number;
  /** Hint that the referee may end the game at this goal difference. */
  goalDiffStop: boolean;
  goalDiffLimit: number;
  /** Overtime and shoot-out after a draw. */
  overtime: boolean;
  /** A goal in the first half of overtime decides. */
  silverGoal: boolean;
  /** The lead confirms every closed protocol (four-eyes principle). */
  confirmProtocol: boolean;
  /** What the referee display shows besides score and fouls. */
  showClock: boolean;
  showTimeouts: boolean;
  showThrows: boolean;
  showEightSeconds: boolean;
  showPenalties: boolean;
}

/** Score for a no-show: 3:0, internationally 5:0 (IBSA). */
export const usualForfeit = (international: boolean) => (international ? "5:0" : "3:0");

export const DEFAULT_RULES: Rules = {
  halfMinutes: 5,
  halves: 2,
  halftimeMinutes: 2,
  betweenGamesMinutes: 13,
  startTime: "10:00",
  fields: 1,
  mode: "single",
  pointsWin: 2,
  pointsDraw: 1,
  pointsLoss: 0,
  noShowPenalty: 2,
  forfeitScore: "3:0",
  tieBreakers: ["points", "goalDifference", "goalsFor", "headToHead"],
  classification: false,
  maxSighted: 1,
  maxPlayers: 6,
  singleDigitNumbers: true,
  international: false,
  stateDerbies: false,
  sideChange: true,
  timeoutsPerHalf: 1,
  timeoutSeconds: 30,
  substitutionsPerHalf: 3,
  goalDiffStop: true,
  goalDiffLimit: 10,
  overtime: false,
  silverGoal: true,
  confirmProtocol: false,
  showClock: true,
  showTimeouts: true,
  showThrows: true,
  showEightSeconds: true,
  showPenalties: true,
};

/** Rules with every missing field taken from the defaults (an older document lacks newer fields). */
export function withDefaults(partial: Partial<Rules> | undefined): Rules {
  return { ...DEFAULT_RULES, ...partial };
}

const LIMITS: Partial<Record<keyof Rules, [number, number]>> = {
  halfMinutes: [1, 60],
  halves: [1, 4],
  halftimeMinutes: [0, 60],
  betweenGamesMinutes: [0, 120],
  fields: [1, 4],
  pointsWin: [0, 10],
  pointsDraw: [0, 10],
  pointsLoss: [0, 10],
  noShowPenalty: [0, 10],
  maxSighted: [0, 20],
  maxPlayers: [1, 30],
  timeoutsPerHalf: [0, 10],
  timeoutSeconds: [5, 300],
  substitutionsPerHalf: [0, 20],
  goalDiffLimit: [1, 50],
};

/** A problem with the rules in plain words, or null. Checked in the UI before saving. */
export function rulesProblem(r: Rules): string | null {
  for (const [key, [min, max]] of Object.entries(LIMITS) as [keyof Rules, [number, number]][]) {
    const v = r[key];
    if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) return `${key} must be a whole number from ${min} to ${max}`;
  }
  if (r.startTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.startTime)) return "startTime must be HH:MM";
  if (!parseScore(r.forfeitScore)) return "forfeitScore must look like 3:0";
  return null;
}

const TIE_BREAKERS: TieBreaker[] = ["points", "goalDifference", "goalsFor", "headToHead"];

/** Checks rules from outside: only known fields of the right type, together valid. Otherwise null. */
export function cleanRules(input: unknown): Partial<Rules> | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;
  const out: Record<string, unknown> = {};
  for (const [key, usual] of Object.entries(DEFAULT_RULES)) {
    const v = (input as Record<string, unknown>)[key];
    if (v === undefined) continue;
    if (Array.isArray(usual) ? !Array.isArray(v) || v.length !== TIE_BREAKERS.length || !TIE_BREAKERS.every((x) => v.includes(x)) : typeof v !== typeof usual) return null;
    out[key] = v;
  }
  if (out.mode !== undefined && out.mode !== "single" && out.mode !== "double") return null;
  return rulesProblem(withDefaults(out)) ? null : out;
}

/** Length of one slot: playing time, half-time and the buffer until the next game. */
export const slotMinutes = (r: Rules) => r.halfMinutes * r.halves + r.halftimeMinutes + r.betweenGamesMinutes;

/**
 * Extra minutes before a time slot, by slot number: a lunch break, or a delay on the day. It moves
 * that slot and every later one on all fields, so games never overlap. Stored as setting:schedule.
 */
export type Delays = Record<string, number>;

/** Planned start of a slot as an ISO string, or undefined without date and start time. */
export function slotStart(r: Rules, date: string | undefined, slot: number, delays: Delays = {}): string | undefined {
  if (!date || !r.startTime) return undefined;
  const start = new Date(`${date}T${r.startTime}:00`);
  if (Number.isNaN(start.getTime())) return undefined;
  start.setMinutes(start.getMinutes() + slot * slotMinutes(r) + delayUntil(delays, slot));
  return start.toISOString();
}

const delayUntil = (delays: Delays, slot: number) =>
  Object.entries(delays).reduce((sum, [s, m]) => (Number(s) <= slot ? sum + m : sum), 0);

/**
 * The delays after a slot was given a new start ("HH:MM"), or null if that would be before the game
 * in the previous slot has ended. Slot 0 is the start time itself and belongs to the rules.
 */
export function moveSlot(r: Rules, delays: Delays, slot: number, time: string): Delays | null {
  const toMinutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  if (slot < 1 || !r.startTime || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const { [slot]: _old, ...others } = delays;
  const earliest = toMinutes(r.startTime) + slot * slotMinutes(r) + delayUntil(others, slot);
  const extra = toMinutes(time) - earliest;
  // Shorter than planned is fine as long as the playing time itself fits.
  if (extra < -r.betweenGamesMinutes) return null;
  return extra === 0 ? others : { ...others, [slot]: extra };
}

export function parseScore(s: string): { winner: number; loser: number } | null {
  const m = /^\s*(\d{1,2})\s*:\s*(\d{1,2})\s*$/.exec(s);
  if (!m) return null;
  const winner = Number(m[1]);
  const loser = Number(m[2]);
  return winner > loser ? { winner, loser } : null;
}
