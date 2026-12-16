// How final games and their open sides are called.
import type { FinalDef, GameDoc, Side, Source } from "@tt/shared";
import { t } from "./i18n.ts";

type Game = Pick<GameDoc, "teamA" | "teamB" | "final">;

export function finalName(f: Pick<FinalDef, "key" | "name">): string {
  if (f.name) return f.name;
  const [, kind, no] = /^(QF|SF|F|P)(\d*)$/.exec(f.key) ?? [];
  if (kind === "QF") return t.finals.quarter(no!);
  if (kind === "SF") return t.finals.semi(no!);
  if (kind === "F" || f.key === "P1") return t.finals.final;
  const [, from, to, n] = /^R(\d+)-(\d+)-(\d+)$/.exec(f.key) ?? [];
  if (n) return t.finals.placesGame(n, from!, to!);
  return kind === "P" ? t.finals.placeGame(no!) : t.finals.ownGame;
}

/** "1. Gruppe A", "Sieger Halbfinale 1", or the team's name. */
export function sourceText(s: Source, finals: readonly Pick<FinalDef, "key" | "name">[], team: (id: string) => string): string {
  if ("team" in s) return team(s.team);
  if ("place" in s) return s.group ? t.finals.groupPlace(s.place, s.group) : t.finals.tablePlace(s.place);
  const key = "winner" in s ? s.winner : s.loser;
  const from = finals.find((f) => f.key === key);
  const name = from ? finalName(from) : "?";
  return "winner" in s ? t.finals.winnerOf(name) : t.finals.loserOf(name);
}

/** The team on this side, or where it will come from. */
export function sideName(g: Game, side: Side, games: readonly Game[], team: (id: string) => string): string {
  const id = side === "A" ? g.teamA : g.teamB;
  if (id || !g.final) return team(id);
  return sourceText(side === "A" ? g.final.a : g.final.b, games.flatMap((x) => (x.final ? [x.final] : [])), team);
}
