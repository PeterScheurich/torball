import { useState } from "react";
import { finalRanking, groupTables, ids, OVERALL, overallScorers, overallTables, type Competition, type Matchday, type GameDoc, type GameResult, type GroupTable, type Rules, type Scorer, type SettingDoc, type TeamDoc, type TieOrder } from "@tt/shared";
import type { TournamentDb } from "../../data/tournamentDb.ts";
import { fetchEarlier } from "../../data/matchdays.ts";
import { formatDate } from "../../format.ts";
import { t } from "../../i18n.ts";
import { SaveNotice, useNotice } from "../SaveNotice.tsx";

/** For the lead: settles a tie the rules leave open. */
export interface Deciding {
  db: TournamentDb;
  tournamentId: string;
  doc?: SettingDoc<TieOrder>;
  competition?: SettingDoc<Competition>;
}

export function StandingsSection({ rules, teams, games, results, groups = 1, order = {}, deciding, earlier, scorers, scorersOnly, simple, asList }: {
  rules: Rules;
  teams: Pick<TeamDoc, "_id" | "name" | "group">[];
  games: Pick<GameDoc, "_id" | "teamA" | "teamB" | "final" | "winner">[];
  results: Map<string, GameResult>;
  groups?: number;
  order?: TieOrder;
  deciding?: Deciding;
  /** Competition: the matchdays before this one. */
  earlier?: Matchday[];
  /** Module "protocol". */
  scorers?: Scorer[];
  /** Public page with the scorers released but not the results. */
  scorersOnly?: boolean;
  /** Public page: the points right after the team, and no columns that only the lead needs. */
  simple?: boolean;
  /** Public page: sentences instead of tables. */
  asList?: boolean;
}) {
  const { message, announce } = useNotice();
  const [error, setError] = useState<string | null>(null);
  const overall = earlier?.length ? overallTables({ rules, groups, teams, games, results, order, earlier }) : undefined;
  const name = (id: string) => (overall?.teams ?? teams).find((x) => x._id === id)?.name ?? "?";
  if (scorersOnly) return scorers?.length ? <Scorers list={scorers} team={name} asList={asList} /> : <p>{t.standings.noGoals}</p>;
  if (teams.length === 0) return <p>{t.tournament.noTeams}</p>;
  const tables = groupTables({ rules, groups, teams, games, results, order });
  const ranking = finalRanking(games, results);

  async function decide(group: string, list: string[], text: string) {
    if (!deciding) return;
    setError(null);
    try {
      await deciding.db.save<SettingDoc<TieOrder>>({
        ...(deciding.doc ?? { _id: ids.order, docType: "setting", tournamentId: deciding.tournamentId, value: {} }),
        value: { ...order, [group]: list },
      });
      announce(text);
      // The button is gone with the tie.
      document.getElementById(`table-${group}`)?.focus();
    } catch {
      setError(t.errors.generic);
    }
  }

  function reload() {
    const doc = deciding?.competition;
    if (!doc) return;
    setError(null);
    void fetchEarlier(doc.value)
      .then((value) => deciding.db.save({ ...doc, value }))
      .then(() => announce(t.competition.reloaded), () => setError(t.competition.reloadFailed));
  }

  // The overall table first: in a competition that is the one people look for.
  const days = overall ? [{ prefix: OVERALL, tables: overall.tables }, { prefix: "", tables }] : [{ prefix: "", tables }];

  return (
    <>
      {error && <p role="alert" className="error">{error}</p>}
      {deciding && <SaveNotice message={message} />}
      {ranking.length > 0 && (
        <section aria-labelledby="ranking-heading">
          <h3 id="ranking-heading">{t.finals.ranking}</h3>
          <ul className="list plain">
            {ranking.map((r) => (
              <li key={r.place}>
                {t.finals.placeOf(r.place)} <strong>{name(r.teamId)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}
      {days.flatMap(({ prefix, tables: list }) => list.map((table) => {
        const group = prefix + (table.group ?? "");
        const title = [overall && (prefix ? t.competition.overall : t.competition.thisDay), table.group && t.finals.group(table.group)].filter(Boolean).join(", ");
        const decided = order[group] ?? [];
        return (
          <section key={group} id={`table-${group}`} tabIndex={-1} aria-label={title || t.areas.tabelle}>
            {(title || ranking.length > 0) && <h3>{title || t.areas.tabelle}</h3>}
            {table.ties.map((tie) => (
              <div key={tie.fromPlace} className="hint-box">
                <p>{t.standings.tie(tie.fromPlace, tie.toPlace, tie.teamIds.map(name).join(", "))}</p>
                {deciding && table.complete && (
                  <div className="row-actions">
                    {tie.teamIds.map((id) => (
                      <button key={id} type="button" className="button-secondary" onClick={() => void decide(group, [...decided.filter((x) => !tie.teamIds.includes(x)), id], t.finals.tieDecided(name(id), tie.fromPlace))}>
                        {t.finals.putFirst(name(id), tie.fromPlace)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {table.decided && (
              <p>
                {t.finals.decidedNote}{" "}
                {deciding && (
                  <button type="button" className="button-plain" onClick={() => void decide(group, [], t.finals.tieUndone)}>
                    {t.finals.undoTie}
                  </button>
                )}
              </p>
            )}
            {table.rows.length === 0 ? <p>{t.finals.emptyGroup}</p> : asList ? <PlacesList table={table} name={name} /> : <Table table={table} name={name} simple={simple} />}
          </section>
        );
      }))}
      {scorers && (
        <Scorers list={earlier ? overallScorers(earlier, scorers) : scorers} team={name} asList={asList} />
      )}
      {earlier?.map((day, i) => (
        <details key={i}>
          <summary>{t.competition.results(i + 1, [day.name, formatDate(day.date)].filter(Boolean).join(", "))}</summary>
          <ul className="list">
            {day.games.map((g, j) => (
              <li key={j}>
                {name(g.teamA)} – {name(g.teamB)} <strong>{g.a} : {g.b}</strong>
                {g.noShow && ` (${t.schedule.absentNote}: ${name(g.noShow === "A" ? g.teamA : g.teamB)})`}
              </li>
            ))}
          </ul>
        </details>
      ))}
      {deciding?.competition && (
        <p className="no-print">
          <button type="button" className="button-secondary" onClick={reload}>{t.competition.reload}</button>
        </p>
      )}
    </>
  );
}

function PlacesList({ table, name }: { table: GroupTable; name: (id: string) => string }) {
  const x = t.publicPage.list;
  return (
    <ul className="list">
      {table.rows.map((r, i) => (
        <li key={r.teamId}>
          {t.finals.placeOf(i + 1)} <strong>{name(r.teamId)}</strong>, {x.points(r.points)}, {x.games(r.played)}, {x.goals(r.goalsFor, r.goalsAgainst)}
        </li>
      ))}
    </ul>
  );
}

function Table({ table, name, simple }: { table: GroupTable; name: (id: string) => string; simple?: boolean }) {
  return (
    <div className="table-wrapper">
      <table className={simple ? "data-table games" : "data-table"}>
        <thead>
          <tr>
            <th scope="col">{t.standings.place}</th>
            <th scope="col">{t.standings.team}</th>
            {simple && <th scope="col">{t.standings.points}</th>}
            <th scope="col">{t.standings.played}</th>
            {!simple && (
              <>
                <th scope="col">{t.standings.won}</th>
                <th scope="col">{t.standings.drawn}</th>
                <th scope="col">{t.standings.lost}</th>
              </>
            )}
            <th scope="col">{t.standings.goals}</th>
            <th scope="col">{t.standings.difference}</th>
            {!simple && <th scope="col">{t.standings.points}</th>}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r, i) => (
            <tr key={r.teamId}>
              <td>{i + 1}</td>
              <th scope="row">{name(r.teamId)}</th>
              {simple && <td><strong>{r.points}</strong></td>}
              <td>{r.played}</td>
              {!simple && (
                <>
                  <td>{r.won}</td>
                  <td>{r.drawn}</td>
                  <td>{r.lost}</td>
                </>
              )}
              <td>
                {r.goalsFor}:{r.goalsAgainst}
              </td>
              <td>{r.goalDifference > 0 ? `+${r.goalDifference}` : r.goalDifference}</td>
              {!simple && <td>{r.points}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Scorers({ list, team, asList }: { list: Scorer[]; team: (id: string) => string; asList?: boolean }) {
  if (!list.length) return null;
  /** The same number of goals is the same place. */
  const place = (s: Scorer) => list.findIndex((x) => x.goals === s.goals) + 1;
  const who = (s: Scorer) => [s.number === undefined ? "" : t.protocol.shirt(s.number), s.name].filter(Boolean).join(" ");
  if (asList)
    return (
      <section aria-labelledby="scorers-heading">
        <h3 id="scorers-heading">{t.standings.scorers}</h3>
        <ul className="list">
          {list.map((s) => (
            <li key={s.key}>
              {t.finals.placeOf(place(s))} <strong>{who(s)}</strong>, {team(s.teamId)}, {t.publicPage.list.scored(s.goals)}
            </li>
          ))}
        </ul>
      </section>
    );
  return (
    <section aria-labelledby="scorers-heading">
      <h3 id="scorers-heading">{t.standings.scorers}</h3>
      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">{t.standings.place}</th>
              <th scope="col">{t.standings.player}</th>
              <th scope="col">{t.standings.team}</th>
              <th scope="col">{t.standings.goals}</th>
            </tr>
          </thead>
          <tbody>
            {list.map((s) => (
              <tr key={s.key}>
                <td>{place(s)}</td>
                <th scope="row">{who(s)}</th>
                <td>{team(s.teamId)}</td>
                <td>{s.goals}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
