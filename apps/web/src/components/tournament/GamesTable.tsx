import { gameGroup, gameNumbers, type GameDoc, type GameResult, type TeamDoc } from "@tt/shared";
import { finalName, sideName } from "../../finalText.ts";
import { formatTime } from "../../format.ts";
import { t } from "../../i18n.ts";

type Game = Pick<GameDoc, "_id" | "teamA" | "teamB" | "slot" | "field" | "start" | "refereeId" | "final" | "winner">;

/** The schedule to read (public page, printouts). Numbers count over all games, not just those shown. */
export function GamesTable({ games, all = games, team, grouped, results, referee }: {
  games: readonly Game[];
  all?: readonly Game[];
  team: (id: string) => string;
  /** The teams of a tournament with groups: each game says which one it belongs to. */
  grouped?: readonly Pick<TeamDoc, "_id" | "group">[];
  /** Shows the results column. */
  results?: Map<string, GameResult>;
  /** Shows the referee column. */
  referee?: (id: string | undefined) => string;
}) {
  const numbers = gameNumbers(all);
  const sorted = [...games].sort((a, b) => numbers.get(a._id)! - numbers.get(b._id)!);
  const fields = new Set(all.map((g) => g.field ?? 1)).size > 1;
  const times = all.some((g) => g.start);
  return (
    <div className="table-wrapper">
      <table className="data-table games">
        <thead>
          <tr>
            <th scope="col">{t.schedule.no}</th>
            {times && <th scope="col">{t.schedule.time}</th>}
            {fields && <th scope="col">{t.schedule.field}</th>}
            <th scope="col" className="team">{t.print.teamA}</th>
            {results && <th className="score-cell" scope="col">{t.schedule.result}</th>}
            <th scope="col" className="team">{t.print.teamB}</th>
            {referee && <th scope="col">{t.areas.schiedsrichter}</th>}
          </tr>
        </thead>
        <tbody>
          {sorted.map((g) => {
            const r = results?.get(g._id);
            const group = grouped && gameGroup(g, grouped);
            return (
              <tr key={g._id}>
                <td>
                  {numbers.get(g._id)}
                  {g.final && <span className="note">{finalName(g.final)}</span>}
                  {group && <span className="note">{t.finals.group(group)}</span>}
                </td>
                {times && <td>{formatTime(g.start)}</td>}
                {fields && <td>{g.field ?? 1}</td>}
                <td className="team">{sideName(g, "A", all, team)}</td>
                {results && (
                  <td className="score-cell">
                    {r ? `${r.a} : ${r.b}` : ""}
                    {r?.live && <span className="note">{t.schedule.live}</span>}
                    {r && !r.live && r.a === r.b && g.final && g.winner && <span className="note">{t.finals.goesOn(team(g.winner === "A" ? g.teamA : g.teamB))}</span>}
                    {r?.noShow && <span className="note">{t.print.absent(team(r.noShow === "A" ? g.teamA : g.teamB))}</span>}
                  </td>
                )}
                <td className="team">{sideName(g, "B", all, team)}</td>
                {referee && <td>{referee(g.refereeId)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
