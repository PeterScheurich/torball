// The modes that come with the program. They are plain data of the same kind as the templates people
// save themselves (apps/server/src/modes.ts): another one is an entry here plus its name in the texts,
// and an editor only has to write a ModeSettings. A tournament always gets a copy.
import { cleanMode, type FinalDef, type Group, type ModeSettings, type Source } from "./finals.ts";

export interface ModePreset {
  id: string;
  /** Made for this many teams; `exactly`: with any other number games stay without teams. */
  teams: number;
  exactly?: boolean;
  value: ModeSettings;
}

const at = (place: number, group: Group): Source => ({ place, group });
const W = (winner: string): Source => ({ winner });
const L = (loser: string): Source => ({ loser });
const game = (key: string, a: Source, b: Source, decides?: number): FinalDef => ({ key, a, b, ...(decides ? { decides } : {}) });
/** The games that decide four places, from two games before: losers first, so the best game comes last. */
const lastFour = (one: string, two: string, place: number): FinalDef[] => [
  game(`P${place + 2}`, L(one), L(two), place + 2),
  game(place === 1 ? "F" : `P${place}`, W(one), W(two), place),
];
const base = { third: true, placement: false } as const;
const quarters = [game("QF1", at(1, "A"), at(4, "B")), game("QF2", at(2, "A"), at(3, "B")), game("QF3", at(1, "B"), at(4, "A")), game("QF4", at(2, "B"), at(3, "A"))];
const semis = [game("SF1", W("QF1"), W("QF2")), game("SF2", W("QF3"), W("QF4"))];

// Keys like "R5-8-1" are "game 1 for the places 5 to 8" (see finalName() in the web app).
export const MODE_PRESETS = [
  { id: "table", teams: 3, value: { groups: 1, finals: 0, third: false, placement: false } },
  { id: "tableFinal", teams: 4, value: { groups: 1, finals: 2, third: false, placement: true } },
  { id: "tableSemi", teams: 4, value: { ...base, groups: 1, finals: 4 } },
  { id: "twoPlaces", teams: 4, value: { groups: 2, finals: 0, third: false, placement: true } },
  { id: "twoSemi", teams: 6, value: { groups: 2, finals: 4, third: true, placement: true } },
  { id: "twoSix", teams: 6, value: { groups: 2, finals: 6, third: true, placement: true } },
  { id: "twoQuarter", teams: 8, value: { groups: 2, finals: 8, third: true, placement: true } },
  {
    id: "twoConsolation",
    teams: 8,
    exactly: true,
    value: {
      ...base,
      groups: 2,
      finals: 4,
      games: [
        game("R5-8-1", at(3, "A"), at(4, "B")),
        game("R5-8-2", at(3, "B"), at(4, "A")),
        game("SF1", at(1, "A"), at(2, "B")),
        game("SF2", at(1, "B"), at(2, "A")),
        ...lastFour("R5-8-1", "R5-8-2", 5),
        ...lastFour("SF1", "SF2", 1),
      ],
    },
  },
  {
    id: "twoAll",
    teams: 8,
    exactly: true,
    value: {
      ...base,
      groups: 2,
      finals: 8,
      games: [...quarters, game("R5-8-1", L("QF1"), L("QF2")), game("R5-8-2", L("QF3"), L("QF4")), ...semis, ...lastFour("R5-8-1", "R5-8-2", 5), ...lastFour("SF1", "SF2", 1)],
    },
  },
  {
    id: "fourQuarter",
    teams: 8,
    value: {
      ...base,
      groups: 4,
      finals: 8,
      // Two teams of the same group only meet again in the final or the game for place 3.
      games: [
        game("QF1", at(1, "A"), at(2, "B")),
        game("QF2", at(1, "C"), at(2, "D")),
        game("QF3", at(1, "B"), at(2, "A")),
        game("QF4", at(1, "D"), at(2, "C")),
        ...semis,
        ...lastFour("SF1", "SF2", 1),
      ],
    },
  },
  {
    id: "fourPlaces",
    teams: 12,
    exactly: true,
    value: {
      ...base,
      groups: 4,
      finals: 4,
      games: [
        game("R9-12-1", at(3, "A"), at(3, "B")),
        game("R9-12-2", at(3, "C"), at(3, "D")),
        game("R5-8-1", at(2, "A"), at(2, "B")),
        game("R5-8-2", at(2, "C"), at(2, "D")),
        game("SF1", at(1, "A"), at(1, "B")),
        game("SF2", at(1, "C"), at(1, "D")),
        ...lastFour("R9-12-1", "R9-12-2", 9),
        ...lastFour("R5-8-1", "R5-8-2", 5),
        ...lastFour("SF1", "SF2", 1),
      ],
    },
  },
] as const satisfies readonly ModePreset[];
export type PresetId = (typeof MODE_PRESETS)[number]["id"];

/** Same settings, whatever the order of their fields. */
export const sameMode = (a: ModeSettings, b: ModeSettings) => JSON.stringify(cleanMode(a) ?? a) === JSON.stringify(cleanMode(b));
