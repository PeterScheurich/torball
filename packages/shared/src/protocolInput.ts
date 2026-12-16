// Input for the live protocol as a pure state machine. Buttons on the screen, the keyboard and a
// later button panel all press the same keys. Ported from the first version, where its rules were
// settled with the product owner (21.08.2026):
//  - a digit without an action books a throw; the last digit books at once with one-digit shirts;
//  - actions without a player book at once; clock and half-time win over an open input.
import type { Side } from "./documents.ts";

export const PROTOCOL_ACTIONS = ["goal", "throw", "control", "foul", "freeThrow", "penalty", "timeout", "techTimeout", "substitution", "shootout", "ownGoal"] as const;
export type ProtocolAction = (typeof PROTOCOL_ACTIONS)[number];

/** Shirt numbers each action needs; a substitution takes "out", then "in". */
export const NUMBERS_NEEDED: Record<ProtocolAction, number> = {
  goal: 1, throw: 1, control: 0, foul: 1, freeThrow: 0, penalty: 0, timeout: 0, techTimeout: 0, substitution: 2, shootout: 1, ownGoal: 0,
};

export interface InputState {
  side?: Side;
  action?: ProtocolAction;
  numbers: string[];
  /** Digits typed so far of a two-digit number. */
  typing: string;
}
export const NO_INPUT: InputState = { numbers: [], typing: "" };

export type InputKey =
  | { key: "side"; side: Side }
  | { key: "action"; action: ProtocolAction }
  | { key: "digit"; digit: string }
  | { key: "ok" | "undo" | "discard" | "clock" | "halftime" };

export type Command = { do: "book"; side: Side; action: ProtocolAction; numbers: string[] } | { do: "clock" | "halftime" | "undo" };

export interface InputResult {
  state: InputState;
  command?: Command;
  /** An unfinished input was thrown away. */
  discarded?: boolean;
}

export const inputOpen = (s: InputState) => s.action !== undefined || s.typing !== "";

export function press(state: InputState, k: InputKey, singleDigit: boolean): InputResult {
  const open = inputOpen(state);
  const side = state.side;
  const done: InputState = { ...NO_INPUT, side };
  const book = (action: ProtocolAction, numbers: string[]): InputResult => ({ state: done, command: { do: "book", side: side!, action, numbers } });
  switch (k.key) {
    case "side":
      return { state: { ...NO_INPUT, side: k.side } };
    case "clock":
    case "halftime":
      return { state: NO_INPUT, command: { do: k.key }, discarded: open };
    case "undo":
      // Wrongly typed is not yet booked: the first press only takes back the input.
      return open ? { state: done, discarded: true } : { state: done, command: { do: "undo" } };
    case "discard":
      return { state: done, discarded: open };
    case "action":
      if (!side) return { state };
      return NUMBERS_NEEDED[k.action] === 0 ? book(k.action, []) : { state: { side, action: k.action, numbers: [], typing: "" } };
    case "digit": {
      if (!side) return { state };
      const action = state.action ?? "throw";
      if (!singleDigit) return { state: { ...state, action, typing: (state.typing + k.digit).slice(-2) } };
      const numbers = [...state.numbers, k.digit];
      return numbers.length >= NUMBERS_NEEDED[action] ? book(action, numbers) : { state: { ...state, action, numbers } };
    }
    case "ok": {
      if (!side || !state.action || !state.typing) return { state };
      const numbers = [...state.numbers, String(Number(state.typing))];
      return numbers.length >= NUMBERS_NEEDED[state.action] ? book(state.action, numbers) : { state: { ...state, numbers, typing: "" } };
    }
  }
}

/** Key on the keyboard -> key of the protocol. Side "A" is the LEFT team on the screen, "B" the right one. */
export const KEYBOARD: Record<string, InputKey> = {
  a: { key: "side", side: "A" },
  b: { key: "side", side: "B" },
  g: { key: "action", action: "goal" },
  x: { key: "action", action: "throw" },
  k: { key: "action", action: "control" },
  f: { key: "action", action: "foul" },
  s: { key: "action", action: "freeThrow" },
  p: { key: "action", action: "penalty" },
  t: { key: "action", action: "timeout" },
  m: { key: "action", action: "techTimeout" },
  e: { key: "action", action: "substitution" },
  r: { key: "action", action: "shootout" },
  " ": { key: "clock" },
  h: { key: "halftime" },
  Enter: { key: "ok" },
  Backspace: { key: "undo" },
  Escape: { key: "discard" },
  ...Object.fromEntries("0123456789".split("").map((digit) => [digit, { key: "digit", digit } as InputKey])),
};

/** The key that belongs to an action, for the labels of the buttons. */
export const keyOf = (action: ProtocolAction) => Object.entries(KEYBOARD).find(([, k]) => k.key === "action" && k.action === action)?.[0]?.toUpperCase();
