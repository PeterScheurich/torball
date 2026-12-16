import { Link } from "react-router-dom";
import { gameNumbers, moduleOn, slotMinutes } from "@tt/shared";
import type { TournamentData } from "../../data/useTournament.ts";
import type { TournamentDb } from "../../data/tournamentDb.ts";
import { sideName } from "../../finalText.ts";
import { formatDate, formatTime } from "../../format.ts";
import { t } from "../../i18n.ts";
import type { PrintDoc } from "../../pages/PrintPage.tsx";
import { BasicsForm } from "./BasicsForm.tsx";
import { CloseTournament } from "./CloseTournament.tsx";
import { ModulesForm } from "./ModulesForm.tsx";
import { TournamentCheck } from "./TournamentCheck.tsx";

/** Where things stand and what comes next. */
export function Overview({ base, data, db, canEdit, isLead, withHall }: { base: string; data: TournamentData; db: TournamentDb; canEdit: boolean; isLead: boolean; withHall: boolean }) {
  const { teams, games, results, rules, tournament } = data;
  const name = (id: string) => teams.find((x) => x._id === id)?.name ?? "?";
  const numbers = gameNumbers(games);
  const open = games.filter((g) => !results.has(g._id)).sort((a, b) => numbers.get(a._id)! - numbers.get(b._id)!);
  const next = open[0];

  let step: { text: string; to?: string; label?: string };
  if (games.length === 0) {
    const missing = teams.length < 2;
    const undealt = data.groups > 1 && !teams.some((x) => x.group);
    step = canEdit
      ? { text: missing ? t.overview.teamsMissing : undealt ? t.overview.groupsMissing : t.overview.planMissing, to: `einrichten/${missing ? "mannschaften" : undealt ? "modus" : "spielplan"}`, label: t.overview.continueSetup }
      : { text: t.schedule.none };
  } else if (next) {
    step = { text: t.overview.nextGame(numbers.get(next._id)!, sideName(next, "A", games, name), sideName(next, "B", games, name), formatTime(next.start)), to: "spielplan", label: t.overview.toSchedule };
  } else {
    step = { text: t.overview.allDone, to: "tabelle", label: t.overview.toStandings };
  }

  return (
    <>
      <section className="panel" aria-labelledby="next-heading">
        <h3 id="next-heading">{t.overview.next}</h3>
        <p>{step.text}</p>
        {step.to && (
          <Link to={`${base}/${step.to}`} className="button-link">
            {step.label}
          </Link>
        )}
      </section>
      <h3>{t.overview.facts}</h3>
      <ul className="list">
        {data.competition && <li>{t.competition.day(data.competition.earlier.length + 1, data.competition.earlier.map((d) => d.name).join(", "))}</li>}
        <li>{t.teams.count(teams.length)}</li>
        <li>{games.length ? t.overview.results(games.length - open.length, games.length) : t.schedule.none}</li>
        <li>{rules.mode === "double" ? t.rules.modeDouble : t.rules.modeSingle}</li>
        <li>{t.overview.times(rules.startTime ?? "", slotMinutes(rules))}</li>
      </ul>
      <h3>{t.basics.title}</h3>
      {tournament && canEdit ? (
        <BasicsForm doc={tournament} db={db} all />
      ) : (
        <ul className="list">
          <li>
            {t.tournaments.date}: {formatDate(tournament?.date) || t.basics.none}
          </li>
          <li>
            {t.basics.venue}: {tournament?.venue ?? t.basics.none}
          </li>
        </ul>
      )}
      <h3>{t.print.title}</h3>
      <p>{t.print.intro}</p>
      <ul className="list">
        {(["info", "spielplan", "ergebnisse", ...(moduleOn(data.modules, "referees") ? ["schiedsrichter"] : [])] as PrintDoc[]).map((d) => (
          <li key={d}>
            <Link to={`${base}/drucken/${d}`}>{t.print.docs[d]}</Link>
          </li>
        ))}
      </ul>
      {tournament && canEdit && (
        <>
          <h3>{t.modules.title}</h3>
          <ModulesForm tournamentId={tournament.tournamentId} db={db} modules={data.modules} doc={data.modulesDoc} started={data.begun.size > 0} />
          <TournamentCheck data={data} />
        </>
      )}
      {tournament && isLead && <CloseTournament data={data} db={db} withHall={withHall} />}
    </>
  );
}
