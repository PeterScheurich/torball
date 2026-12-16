import { useEffect, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { effectiveEvents, finalWinner, gameNumbers, inOrder, moduleOn, otherSide, protocolState, scorerList, type GameDoc, type Side } from "@tt/shared";
import { publicUrl } from "../data/publicPage.ts";
import { useTournament, type TournamentData } from "../data/useTournament.ts";
import { QrCode } from "../components/QrCode.tsx";
import { Facts, RulesList } from "../components/tournament/RulesList.tsx";
import { GamesTable } from "../components/tournament/GamesTable.tsx";
import { refereeName } from "../components/tournament/RefereesSection.tsx";
import { StandingsSection } from "../components/tournament/StandingsSection.tsx";
import { finalName } from "../finalText.ts";
import { formatDate, formatTime } from "../format.ts";
import { t } from "../i18n.ts";
import { clockText, describe, periodName, periodsOf, playerName, type Names } from "../protocol/text.ts";

export type PrintDoc = keyof typeof t.print.docs;

/**
 * One printout. Plain, well-structured HTML: "Save as PDF" in the print dialogue then gives a tagged
 * PDF that a screen reader can read (decision 2026-12-15: no second way to a PDF).
 */
export function PrintPage() {
  const { id = "", doc = "", gameId } = useParams();
  const { info, error, data, loaded } = useTournament(id);
  const name = data.tournament?.name ?? info?.name ?? "";
  const kind = doc as PrintDoc;
  const game = gameId ? data.games.find((g) => g._id === gameId) : undefined;
  const title = game ? t.print.reportTitle(gameNumbers(data.games).get(game._id) ?? 0) : t.print.docs[kind];

  // The title is what the browser suggests as the file name.
  useEffect(() => {
    if (name && title) document.title = `${title} – ${name}`;
    return () => {
      document.title = t.appName;
    };
  }, [name, title]);

  if (error) return <p role="alert" className="error">{error}</p>;
  if (!info || !loaded) return <p>{t.loading}</p>;
  if (!title || (kind === "spielbericht" && !game)) return <p>{t.print.unknown}</p>;

  const released = data.publicDoc?.value;
  const url = released && Object.values(released).some(Boolean) && kind !== "spielbericht" ? publicUrl(info) : undefined;
  const team = (x: string) => data.teams.find((y) => y._id === x)?.name ?? "?";
  const tour = data.tournament;
  const online = url && (
    <div className="print-qr">
      <QrCode text={url} label={t.publicPage.qrLabel} fileName="qr-code-turnierseite" />
      <p>
        {t.print.online} <a href={url}>{url}</a>
      </p>
    </div>
  );

  let body: ReactNode;
  if (kind === "info")
    body = (
      <>
        <h2>{t.areas.mannschaften}</h2>
        {data.teams.length === 0 ? <p>{t.tournament.noTeams}</p> : (
          <ol className="list">
            {data.teams.map((x) => (
              <li key={x._id}>{[x.name, x.state].filter(Boolean).join(", ")}</li>
            ))}
          </ol>
        )}
        <h2>{t.areas.regeln}</h2>
        <RulesList rules={data.rules} protocol={moduleOn(data.modules, "protocol")} />
      </>
    );
  else if (kind === "spielplan") body = data.games.length ? <GamesTable games={data.games} team={team} grouped={data.groups > 1 ? data.teams : undefined} /> : <p>{t.schedule.none}</p>;
  else if (kind === "ergebnisse")
    body = (
      <>
        <h2>{t.areas.tabelle}</h2>
        <StandingsSection rules={data.rules} teams={data.teams} games={data.games} results={data.results} groups={data.groups} order={data.order} earlier={data.competition?.earlier} scorers={moduleOn(data.modules, "protocol") ? scorerList(data.events, data.players) : undefined} />
        <h2>{t.print.games}</h2>
        {data.games.length ? <GamesTable games={data.games} team={team} grouped={data.groups > 1 ? data.teams : undefined} results={data.results} /> : <p>{t.schedule.none}</p>}
      </>
    );
  else if (kind === "schiedsrichter") body = <RefereeSheets data={data} team={team} />;
  else body = <GameReport data={data} game={game!} />;

  return (
    <article className="print">
      <p className="no-print dialog-actions">
        <button type="button" onClick={() => window.print()}>{t.print.button}</button>
        <Link to={kind === "spielbericht" ? `/t/${id}/game/${encodeURIComponent(gameId!)}` : `/t/${id}`} className="button-link button-secondary">{t.print.back}</Link>
      </p>
      <p className="no-print">{t.print.hint}</p>
      <h1>{title} – {name}</h1>
      <div className="print-head">
        <div>
          <Facts
            rows={[
              [t.tournaments.date, formatDate(tour?.date)],
              [t.print.start, data.rules.startTime && t.clock(data.rules.startTime)],
              [t.basics.venue, tour?.venue],
              ...(kind === "info" ? ([[t.basics.address, tour?.address], [t.basics.contact, tour?.contact]] as [string, string | undefined][]) : []),
            ]}
          />
          {kind === "info" && tour?.notes && <p className="free-text">{tour.notes}</p>}
        </div>
        {online}
      </div>
      {body}
    </article>
  );
}

/** One page per person, to hand out. */
function RefereeSheets({ data, team }: { data: TournamentData; team: (id: string) => string }) {
  const people = data.referees.filter((r) => !r.leadOnly);
  if (people.length === 0) return <p>{t.referees.none}</p>;
  return people.map((r) => {
    const own = data.games.filter((g) => g.refereeId === r._id);
    return (
      <section key={r._id} className="print-page">
        <h2>{refereeName(r)}</h2>
        <p>{[data.tournament?.name, formatDate(data.tournament?.date), data.tournament?.venue].filter(Boolean).join(" · ")}</p>
        {own.length ? <GamesTable games={own} all={data.games} team={team} grouped={data.groups > 1 ? data.teams : undefined} /> : <p>{t.print.noGames}</p>}
      </section>
    );
  });
}

/** The protocol of one game on paper: squads, every event that counts with the running score, signatures. */
function GameReport({ data, game }: { data: TournamentData; game: GameDoc }) {
  const teamId = (s: Side) => (s === "A" ? game.teamA : game.teamB);
  const names: Names = { team: (s) => data.teams.find((x) => x._id === teamId(s))?.name ?? "?", player: (id) => playerName(data.players, id) };
  const all = inOrder(data.events.filter((e) => e.gameId === game._id));
  const state = protocolState(all, data.rules, data.confirmations.filter((c) => c.gameId === game._id));
  const result = data.results.get(game._id);
  const periods = periodsOf(all);
  const referee = data.referees.find((r) => r._id === game.refereeId);
  const score = { A: 0, B: 0 };
  const rows = effectiveEvents(all).map((e) => {
    if (e.type === "G" && e.side) score[e.ownGoal ? otherSide(e.side) : e.side]++;
    return { e, score: e.type === "G" ? `${score.A} : ${score.B}` : "" };
  });

  return (
    <>
      <h2>{t.print.result(names.team("A"), names.team("B"), result ? `${result.a} : ${result.b}` : t.print.noResult)}</h2>
      <Facts
        rows={[
          [t.finals.gameName, game.final && finalName(game.final)],
          [t.print.planned, formatTime(game.start) && t.clock(formatTime(game.start))],
          [t.schedule.field, game.field ?? 1],
          [t.finals.winner, game.final && result && (() => {
            const s = finalWinner(game, result);
            return s && names.team(s);
          })()],
          [t.print.referee, referee && refereeName(referee)],
          [t.print.recorder, state.recorder],
          [t.protocol.fouls, `${state.fouls.A} : ${state.fouls.B}`],
        ]}
      />
      {state.ruling && (
        <p>
          <strong>{t.print.ruling}:</strong> {state.ruling.a !== undefined && t.protocol.ruledResult(state.ruling.a, state.ruling.b ?? 0)} {state.ruling.text}
        </p>
      )}
      <div className="log-teams">
        {(["A", "B"] as const).map((s) => {
          const squad = data.players.filter((p) => p.teamId === teamId(s));
          return (
            <section key={s}>
              <h3>{t.print.squad(names.team(s))}</h3>
              {squad.length ? (
                <ul className="list">
                  {squad.map((p) => (
                    <li key={p._id}>{names.player(p._id)}</li>
                  ))}
                </ul>
              ) : (
                <p>{t.print.noSquad}</p>
              )}
            </section>
          );
        })}
      </div>
      <h3>{t.protocol.events}</h3>
      {rows.length === 0 ? (
        <p>{t.protocol.noEvents}</p>
      ) : (
        <table className="data-table report">
          <thead>
            <tr>
              <th scope="col">{t.protocol.time}</th>
              <th scope="col">{t.protocol.event}</th>
              <th scope="col">{t.print.score}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ e, score: s }) => (
              <tr key={e._id}>
                <td className="nowrap">
                  {periodName(periods.get(e._id) ?? "1")}
                  {e.clock !== undefined && `, ${clockText(e.clock)}`}
                </td>
                <td>{describe(e, names)}</td>
                <td>{s}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="signatures">
        {[t.print.recorder, t.print.referee, t.roles.lead!].map((x) => (
          <p key={x}>{t.print.signature(x)}</p>
        ))}
      </div>
    </>
  );
}
