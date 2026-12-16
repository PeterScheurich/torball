// Referees (module "referees"), ported from the first version. The software proposes and warns; the
// lead may assign anybody to any game.
import type { GameDoc, RefereeDoc, TeamDoc } from "./documents.ts";
import { sameClub } from "./schedule.ts";

export type RefereeConflict = "own-club" | "twice" | "club-plays";

type Game = Pick<GameDoc, "_id" | "teamA" | "teamB" | "slot" | "refereeId">;

/** What speaks against `referee` for `game`, worst first. */
export function refereeConflicts(game: Game, referee: RefereeDoc, games: readonly Game[], teams: readonly TeamDoc[]): RefereeConflict[] {
  const own = (g: Game) => [g.teamA, g.teamB].some((id) => teams.some((x) => x._id === id && sameClub(x, referee)));
  const parallel = games.filter((g) => g._id !== game._id && g.slot !== undefined && g.slot === game.slot);
  const out: RefereeConflict[] = [];
  if (own(game)) out.push("own-club");
  if (parallel.some((g) => g.refereeId === referee._id)) out.push("twice");
  if (!out.includes("own-club") && parallel.some(own)) out.push("club-plays");
  return out;
}

/**
 * A proposal for every game in `open`, in playing order: never the own club, never two games at
 * once, if possible not while the own club plays next door, and the work spread evenly. A game
 * nobody can take stays without a referee. `kept` games keep theirs and count for the spread.
 */
export function proposeReferees(
  open: readonly Game[],
  kept: readonly Game[],
  referees: readonly RefereeDoc[],
  teams: readonly TeamDoc[],
): Map<string, string | undefined> {
  const games: Game[] = [...kept, ...open.map((g) => ({ ...g, refereeId: undefined }))];
  const out = new Map<string, string | undefined>();
  const bySlot = [...games].filter((g) => open.some((o) => o._id === g._id)).sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
  for (const game of bySlot) {
    let best: { id: string; cost: number } | undefined;
    for (const r of referees) {
      if (r.leadOnly) continue;
      const conflicts = refereeConflicts(game, r, games, teams);
      if (conflicts.includes("own-club") || conflicts.includes("twice")) continue;
      const cost = games.filter((g) => g.refereeId === r._id).length + (conflicts.length ? 100 : 0);
      if (!best || cost < best.cost) best = { id: r._id, cost };
    }
    game.refereeId = best?.id;
    out.set(game._id, best?.id);
  }
  return out;
}
