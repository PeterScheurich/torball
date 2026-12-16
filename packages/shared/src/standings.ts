// Standings (spec 9.1/9.2/14), ported from the first version (backend/src/ergebnisse/tabelle.ts).
// Every game with a result counts, confirmed or not (spec 14: no confirmation needed before it
// enters the table). Ties that the tie-breakers cannot resolve are REPORTED, not decided: the lead
// decides (decision 31.10.2026 in the first version).
import type { Rules, TieBreaker } from "./rules.ts";

export interface StandingRow {
  teamId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
}

export interface Tie {
  /** 1-based places. */
  fromPlace: number;
  toPlace: number;
  teamIds: string[];
}

interface CountedGame {
  teamA: string;
  teamB: string;
  a: number;
  b: number;
  noShow?: "A" | "B";
}

export function standings(
  rules: Pick<Rules, "pointsWin" | "pointsDraw" | "pointsLoss" | "noShowPenalty" | "tieBreakers">,
  teamIds: readonly string[],
  games: readonly CountedGame[],
  /** Decision of the lead: within a tie these teams come first, in this order. */
  decided: readonly string[] = [],
): { rows: StandingRow[]; ties: Tie[] } {
  const rows = new Map<string, StandingRow>(
    teamIds.map((id) => [id, { teamId: id, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, goalDifference: 0, points: 0 }]),
  );
  const counted = games.filter((g) => rows.has(g.teamA) && rows.has(g.teamB));
  for (const g of counted) {
    const a = rows.get(g.teamA)!;
    const b = rows.get(g.teamB)!;
    a.played++;
    b.played++;
    a.goalsFor += g.a;
    a.goalsAgainst += g.b;
    b.goalsFor += g.b;
    b.goalsAgainst += g.a;
    if (g.a > g.b) {
      a.won++;
      b.lost++;
      a.points += rules.pointsWin;
      b.points += rules.pointsLoss;
    } else if (g.a < g.b) {
      b.won++;
      a.lost++;
      b.points += rules.pointsWin;
      a.points += rules.pointsLoss;
    } else {
      a.drawn++;
      b.drawn++;
      a.points += rules.pointsDraw;
      b.points += rules.pointsDraw;
    }
    if (g.noShow === "A") a.points -= rules.noShowPenalty;
    if (g.noShow === "B") b.points -= rules.noShowPenalty;
  }
  for (const r of rows.values()) r.goalDifference = r.goalsFor - r.goalsAgainst;

  const blocks = order([...rows.values()], rules.tieBreakers, counted, rules).flatMap((b) => {
    const first = b.length > 1 ? decided.flatMap((id) => b.filter((r) => r.teamId === id)) : [];
    const rest = b.filter((r) => !first.includes(r));
    return [...first.map((r) => [r]), ...(rest.length ? [rest] : [])];
  });
  const sorted: StandingRow[] = [];
  const ties: Tie[] = [];
  for (const block of blocks) {
    const members = [...block].sort((x, y) => x.teamId.localeCompare(y.teamId));
    if (members.length > 1 && members.some((r) => r.played > 0)) {
      ties.push({ fromPlace: sorted.length + 1, toPlace: sorted.length + members.length, teamIds: members.map((r) => r.teamId) });
    }
    sorted.push(...members);
  }
  return { rows: sorted, ties };
}

type Scoring = Pick<Rules, "pointsWin" | "pointsDraw" | "pointsLoss">;

/**
 * Splits the teams into ordered blocks; a block with more than one team is a tie the breakers
 * could not resolve. Head-to-head means a mini table of the games AMONG the tied teams (points,
 * then goal difference, then goals) - pairwise comparison would not be transitive with three teams
 * that beat each other in a circle, and such a tie would silently get some order.
 */
function order(group: StandingRow[], breakers: readonly TieBreaker[], games: readonly CountedGame[], scoring: Scoring): StandingRow[][] {
  if (group.length < 2 || breakers.length === 0) return [group];
  const [first, ...rest] = breakers;
  const key: (r: StandingRow) => number[] =
    first === "headToHead"
      ? miniTable(group, games, scoring)
      : (r) => [first === "points" ? r.points : first === "goalDifference" ? r.goalDifference : r.goalsFor];
  const keyed = group.map((r) => ({ r, k: key(r) }));
  keyed.sort((x, y) => lexDesc(x.k, y.k));
  const blocks: StandingRow[][] = [];
  for (let i = 0; i < keyed.length; ) {
    let j = i;
    while (j + 1 < keyed.length && lexDesc(keyed[j]!.k, keyed[j + 1]!.k) === 0) j++;
    blocks.push(keyed.slice(i, j + 1).map((x) => x.r));
    i = j + 1;
  }
  return blocks.flatMap((b) => order(b, rest, games, scoring));
}

const lexDesc = (x: number[], y: number[]) => {
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i]! - x[i]!;
  return 0;
};

function miniTable(group: StandingRow[], games: readonly CountedGame[], s: Scoring) {
  const ids = new Set(group.map((r) => r.teamId));
  const t = new Map(group.map((r) => [r.teamId, { p: 0, d: 0, f: 0 }]));
  for (const g of games) {
    if (!ids.has(g.teamA) || !ids.has(g.teamB)) continue;
    const a = t.get(g.teamA)!;
    const b = t.get(g.teamB)!;
    a.f += g.a;
    b.f += g.b;
    a.d += g.a - g.b;
    b.d += g.b - g.a;
    a.p += g.a > g.b ? s.pointsWin : g.a < g.b ? s.pointsLoss : s.pointsDraw;
    b.p += g.b > g.a ? s.pointsWin : g.b < g.a ? s.pointsLoss : s.pointsDraw;
  }
  return (r: StandingRow) => {
    const x = t.get(r.teamId)!;
    return [x.p, x.d, x.f];
  };
}
