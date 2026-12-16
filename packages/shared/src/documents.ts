// Documents of a tournament database. Rule from the prototype: small documents per topic instead of
// one big tournament document - two devices editing different topics offline then never conflict.

import type { FinalDef, Group } from "./finals.ts";

export interface BaseDoc {
  _id: string;
  _rev?: string;
  docType: string;
  tournamentId: string;
}

/** The tournament's basic data (name, date, venue). Settings live in separate documents. */
export interface TournamentDoc extends BaseDoc {
  docType: "tournament";
  name: string;
  date?: string;
  venue?: string;
  /** How to get there. */
  address?: string;
  /** Who to ask, with phone or mail if wanted. Meant for the public page. */
  contact?: string;
  /** Anything else people should know. */
  notes?: string;
  /** Closed by the lead: everything stays readable, nothing is edited until it is opened again. */
  closedAt?: string;
}

export interface TeamDoc extends BaseDoc {
  docType: "team";
  name: string;
  /** Club name is carried along so the team stays readable without master data (e.g. after upload). */
  clubName?: string;
  clubId?: string;
  /** Federal state - or the country in an international tournament (rule `international`). */
  state?: string;
  /** Up to three coaches or attendants, names only. */
  coaches?: string[];
  /** The group this team plays in. */
  group?: Group;
  /** Place in the list: the teams stay in the order in which they were added. */
  pos?: number;
}

/**
 * A referee in this tournament. No phone number or address: this document is on every device that
 * takes part, also the helpers' phones. Contact data stays in the master data.
 */
export interface RefereeDoc extends BaseDoc {
  docType: "referee";
  firstName?: string;
  lastName: string;
  licence?: boolean;
  clubId?: string;
  clubName?: string;
  /** This person runs the tournament (at most one). */
  lead?: boolean;
  /** Runs the tournament but referees no games. */
  leadOnly?: boolean;
}

export interface PlayerDoc extends BaseDoc {
  docType: "player";
  teamId: string;
  firstName?: string;
  lastName: string;
  /** Shirt number. */
  number?: number;
  sighted?: boolean;
  /**
   * Health data (GDPR art. 9): only recorded if the rule `classification` asks for it (Bundesliga).
   * "AB": a medical certificate exists. "sighted" is not stored here but in `sighted`.
   */
  classification?: Classification;
}

export const CLASSIFICATIONS = ["B1", "B2", "B3", "AB"] as const;
export type Classification = (typeof CLASSIFICATIONS)[number];

export interface GameDoc extends BaseDoc {
  docType: "game";
  teamA: string;
  teamB: string;
  /** Time slot (0-based); games of the same slot run in parallel on different fields. */
  slot?: number;
  /** Field number, 1-based. */
  field?: number;
  /** Planned start, ISO (local time of the venue, see rules.ts). */
  start?: string;
  /** Module "referees": who referees this game. */
  refereeId?: string;
  /**
   * Games after the groups: where the teams come from. `teamA` and `teamB` are then calculated (see
   * finals.ts) and empty while open; what is stored in them does not count.
   */
  final?: FinalDef;
  /** Final game that ended in a draw: who goes on, decided by the lead. */
  winner?: Side;
  /** Set when the planner had to accept a back-to-back game. */
  warning?: string;
}

/**
 * The result of a game, its own document so that roles which may only write results (recorder,
 * protocol) never need to touch the game. Id: result:<gameId without "game:">.
 */
export interface ResultDoc extends BaseDoc {
  docType: "result";
  gameId: string;
  a: number;
  b: number;
  /** The side that did not turn up (forfeit); it loses points on top (spec 9.2). */
  noShow?: "A" | "B";
  /** Final games: who was on court, so a later correction in the group does not change it. */
  teams?: [string, string];
  /** Confirmed as final: from then on only the lead changes it (the database enforces that). */
  final?: boolean;
}

/** Settings, one document per topic. Id: setting:<topic>. */
export interface SettingDoc<T = unknown> extends BaseDoc {
  docType: "setting";
  value: T;
}

/**
 * START protocol begun (name), LINEUP the three on court, GO/STOP clock, B next half, OT next half
 * of overtime, END final whistle, FIN protocol closed (name = signature).
 * W throw, K ball under control, G goal (counts as a throw too, unless `throwId` names the throw it
 * belongs to), F foul, S free throw after a foul, P penalty after the third foul (S and P carry the
 * PUNISHED team, like the foul), FW throw of the shoot-out, T time-out, TT technical time-out,
 * E substitution. SWAP turns the display, HANDOVER another person records (name), PROTEST (text).
 * UNDO annuls the event in `corrects`.
 */
export type EventType =
  | "START" | "LINEUP" | "GO" | "STOP" | "B" | "OT" | "END" | "FIN"
  | "W" | "K" | "G" | "F" | "S" | "P" | "FW" | "T" | "TT" | "E"
  | "SWAP" | "HANDOVER" | "PROTEST" | "UNDO";

export type Side = "A" | "B";

/** Immutable. A correction is a new event. Id: event:<game>:<hlc stamp>. */
export interface EventDoc extends BaseDoc {
  docType: "event";
  gameId: string;
  type: EventType;
  /** When it was recorded, by the recording device's clock (ms). */
  time: number;
  /** Seconds played in the current period, as the recording device showed them. */
  clock?: number;
  side?: Side;
  /** Player document ids. */
  player?: string;
  playerOut?: string;
  players?: string[];
  ownGoal?: boolean;
  /** G: the W or FW event this goal belongs to. */
  throwId?: string;
  /** STOP: recorded by itself together with this event. */
  cause?: string;
  name?: string;
  /** START of a final game: who is on court (like in the result). */
  teams?: [string, string];
  text?: string;
  /** Id of an event this one annuls (UNDO) or replaces (any other type). */
  corrects?: string;
}

/**
 * Only the lead writes these (four-eyes principle); never changed, the newest of a game counts.
 * confirm: the protocol is right. ruling: the official result, decided after a protest or an
 * abandoned game. reopen: the closed protocol may be corrected again.
 */
export interface ConfirmationDoc extends BaseDoc {
  docType: "confirmation";
  gameId: string;
  kind: "confirm" | "ruling" | "reopen";
  time: number;
  name?: string;
  text?: string;
  a?: number;
  b?: number;
}

export const ids = {
  tournament: "tournament",
  team: (uuid: string) => `team:${uuid}`,
  game: (uuid: string) => `game:${uuid}`,
  player: (uuid: string) => `player:${uuid}`,
  result: (gameId: string) => `result:${gameId.replace(/^game:/, "")}`,
  rules: "setting:rules",
  schedule: "setting:schedule",
  modules: "setting:modules",
  public: "setting:public",
  mode: "setting:mode",
  order: "setting:order",
  competition: "setting:competition",
};
