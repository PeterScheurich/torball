import { gameGroup, gameNumbers, type GameDoc, type GameResult, type TeamDoc } from "@tt/shared";
import { finalName, sideName } from "../../finalText.ts";
import { formatTime } from "../../format.ts";
import { t } from "../../i18n.ts";

type Game = Pick<GameDoc, "_id" | "teamA" | "teamB" | "slot" | "field" | "start" | "final" | "winner">;

/** The same as GamesTable, one sentence per game: to listen to, without moving around in a table. */
export function GamesList({ games, all, team, grouped, results }: {
  games: readonly Game[];
  all: readonly Game[];
  team: (id: string) => string;
  grouped?: readonly Pick<TeamDoc, "_id" | "group">[];
  results?: Map<string, GameResult>;
}) {
  const x = t.publicPage.list;
  const numbers = gameNumbers(all);
  const sorted = [...games].sort((a, b) => numbers.get(a._id)! - numbers.get(b._id)!);
  const fields = new Set(all.map((g) => g.field ?? 1)).size > 1;
  return (
    <ul className="list">
      {sorted.map((g) => {
        const r = results?.get(g._id);
        const group = grouped && gameGroup(g, grouped);
        const teams = [sideName(g, "A", all, team), sideName(g, "B", all, team)] as const;
        const where = [
          x.game(numbers.get(g._id)!),
          g.final && finalName(g.final),
          group && t.finals.group(group),
          g.start && t.publicPage.now.at(formatTime(g.start)),
          fields && t.finals.onField(g.field ?? 1),
        ];
        const more = r && [
          r.live && t.schedule.live,
          !r.live && r.a === r.b && g.final && g.winner && t.finals.goesOn(team(g.winner === "A" ? g.teamA : g.teamB)),
          r.noShow && t.print.absent(team(r.noShow === "A" ? g.teamA : g.teamB)),
        ];
        return (
          <li key={g._id}>
            {where.filter(Boolean).join(", ")}: <strong>{r ? t.publicPage.now.score(...teams, r.a, r.b) : t.publicPage.now.game(...teams)}</strong>
            {more?.filter(Boolean).map((m) => `, ${m}`)}
          </li>
        );
      })}
    </ul>
  );
}
