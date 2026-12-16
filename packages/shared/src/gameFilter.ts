// Which games of the schedule somebody wants to see. Every part that is set must fit.
import type { GameDoc, TeamDoc } from "./documents.ts";
import type { GameResult } from "./protocol.ts";

export interface GameFilter {
  team?: string;
  /** A group, or "finals" for the games after the groups. */
  group?: string;
  field?: number;
  /** Only games without an end result; a running game is still open. */
  open?: boolean;
}

type Game = Pick<GameDoc, "_id" | "teamA" | "teamB" | "field" | "final">;

/** The group a game belongs to; none for the games after the groups. */
export const gameGroup = (g: Pick<GameDoc, "teamA" | "final">, teams: readonly Pick<TeamDoc, "_id" | "group">[]) =>
  g.final ? undefined : teams.find((x) => x._id === g.teamA)?.group;

export function filterGames<T extends Game>(
  games: readonly T[],
  f: GameFilter,
  teams: readonly Pick<TeamDoc, "_id" | "group">[],
  results: ReadonlyMap<string, Pick<GameResult, "live">>,
): T[] {
  return games.filter((g) => {
    const r = results.get(g._id);
    return (
      (!f.team || g.teamA === f.team || g.teamB === f.team) &&
      (!f.group || (f.group === "finals" ? !!g.final : gameGroup(g, teams) === f.group)) &&
      (!f.field || (g.field ?? 1) === f.field) &&
      (!f.open || !r || !!r.live)
    );
  });
}
