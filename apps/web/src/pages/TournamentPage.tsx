import { useEffect } from "react";
import { Navigate, NavLink, useParams } from "react-router-dom";
import { can, moduleOn, scorerList, type ModuleSettings } from "@tt/shared";
import { isReadOnlyHere } from "../api.ts";
import { PageHeading } from "../components/PageHeading.tsx";
import { SyncStatus } from "../components/SyncStatus.tsx";
import { AccessSection } from "../components/tournament/AccessSection.tsx";
import { BasicsForm } from "../components/tournament/BasicsForm.tsx";
import { ModeSection } from "../components/tournament/ModeSection.tsx";
import { ModulesForm } from "../components/tournament/ModulesForm.tsx";
import { LockNotice } from "../components/tournament/LockNotice.tsx";
import { Overview } from "../components/tournament/Overview.tsx";
import { refereeName, RefereesSection } from "../components/tournament/RefereesSection.tsx";
import { PublicSettingsForm } from "../components/tournament/PublicSettingsForm.tsx";
import { RulesSection } from "../components/tournament/RulesSection.tsx";
import { ScheduleSection } from "../components/tournament/ScheduleSection.tsx";
import { SETUP_STEPS, SetupFrame, type SetupStep } from "../components/tournament/SetupSteps.tsx";
import { StandingsSection } from "../components/tournament/StandingsSection.tsx";
import { TeamsSection } from "../components/tournament/TeamsSection.tsx";
import { useSyncState, useTournament } from "../data/useTournament.ts";
import { formatDate, today } from "../format.ts";
import { t } from "../i18n.ts";

type Area = keyof typeof t.areas;

/** People who only record games or results see just what they need for that. */
function areasFor(role: string, modules: ModuleSettings): Area[] {
  if (role !== "lead" && role !== "reader") return ["spielplan", "tabelle"];
  return [
    "uebersicht",
    "regeln",
    "mannschaften",
    "modus",
    ...(moduleOn(modules, "referees") ? (["schiedsrichter"] as const) : []),
    "spielplan",
    "tabelle",
    ...(role === "lead" ? (["zugriff"] as const) : []),
  ];
}

/** Where a tournament opens: on the day itself, and for helpers always, straight at the schedule. */
function startArea(role: string, date: string | undefined): Area {
  return date === today() || (role !== "lead" && role !== "reader") ? "spielplan" : "uebersicht";
}

/**
 * The frame of one tournament: the data is opened once here, the area comes from the address
 * (/t/:id/:area, or /t/:id/einrichten/:step while setting up).
 */
export function TournamentPage() {
  const { id = "", area, step } = useParams();
  const { info, error, db, data, loaded, reloadInfo } = useTournament(id);
  const sync = useSyncState(db);
  const name = data.tournament?.name ?? info?.name;
  const title = step ? t.wizard.title : t.areas[area as Area];

  useEffect(() => {
    if (name) document.title = `${title ? `${title} – ` : ""}${name}`;
    return () => {
      document.title = t.appName;
    };
  }, [name, title]);

  if (error) return <p role="alert" className="error">{error}</p>;
  if (!info || !db || !loaded) return <p>{t.loading}</p>;

  const base = `/t/${id}`;
  const date = data.tournament ? data.tournament.date : info.date;
  // While another server holds the tournament, nothing is writable here (the database refuses too).
  const here = isReadOnlyHere(info) ? [] : [info.role];
  // A closed tournament is read-only for everybody; only the lead can open it again.
  const closed = !!data.tournament?.closedAt;
  const roles = closed ? [] : here;
  const areas = areasFor(info.role, data.modules);
  const isLead = can(roles, "tournament", "update");
  const steps = SETUP_STEPS;

  if (step !== undefined ? !steps.includes(step as SetupStep) || !isLead : !areas.includes(area as Area)) {
    return <Navigate to={`${base}/${startArea(info.role, date)}`} replace />;
  }

  const rules = (fold: boolean) => (
    <>
    {data.competition && <p className="hint-box">{t.competition.rulesHint}</p>}
    <RulesSection tournamentId={id} db={db} rules={data.rules} doc={data.rulesDoc} players={data.players} canEdit={can(roles, "setting", "update")} foldScoring={fold} started={data.begun.size > 0} protocol={moduleOn(data.modules, "protocol")} />
    </>
  );
  const teams = (squads: boolean) => (
    <TeamsSection
      tournamentId={id}
      db={db}
      teams={data.teams}
      players={data.players}
      games={data.games}
      begun={data.begun}
      events={data.events}
      rules={data.rules}
      canEdit={can(roles, "team", "create")}
      squads={squads}
    />
  );
  const mode = <ModeSection tournamentId={id} db={db} data={data} canEdit={can(roles, "setting", "update")} />;
  const schedule = (planOnly: boolean) => (
    <ScheduleSection
      tournamentId={id}
      date={date}
      db={db}
      rules={data.rules}
      teams={data.teams}
      games={data.games}
      results={data.results}
      begun={data.begun}
      running={new Set(data.events.filter((e) => e.type === "GO").map((e) => e.gameId))}
      disputed={data.disputed}
      mode={data.mode}
      conflicts={data.conflicts}
      entered={data.entered}
      canPlan={can(roles, "game", "create")}
      canEnterResults={can(roles, "result", "update")}
      canDeleteResults={can(roles, "result", "delete")}
      planOnly={planOnly}
      delays={data.delays}
      delaysDoc={data.delaysDoc}
      protocol={moduleOn(data.modules, "protocol")}
      referees={moduleOn(data.modules, "referees") ? new Map(data.referees.map((r) => [r._id, refereeName(r)])) : undefined}
    />
  );

  return (
    <>
      <div className="tournament-head">
        <h1>{name}</h1>
        <p>
          {date && `${formatDate(date)} · `}
          {t.tournament.yourRole(t.roles[info.role] ?? info.role)}
        </p>
      </div>
      <LockNotice tournamentId={id} info={info} onChanged={reloadInfo} />
      {closed && <p className="hint-box">{t.closing.notice}</p>}
      {step !== undefined ? (
        <SetupFrame key={step} base={base} step={step as SetupStep} steps={steps}>
          {step === "angaben" && data.tournament && <BasicsForm doc={data.tournament} db={db} />}
          {step === "regeln" && (
            <>
              {rules(true)}
              <h3>{t.modules.title}</h3>
              <ModulesForm tournamentId={id} db={db} modules={data.modules} doc={data.modulesDoc} started={data.begun.size > 0} />
            </>
          )}
          {step === "mannschaften" && teams(false)}
          {step === "modus" && mode}
          {step === "spielplan" && schedule(true)}
        </SetupFrame>
      ) : (
        <>
          <nav className="tabs" aria-label={t.areasLabel}>
            {areas.map((a) => (
              <NavLink key={a} to={`${base}/${a}`}>
                {t.areas[a]}
              </NavLink>
            ))}
          </nav>
          <PageHeading level={2} key={area}>
            {t.areas[area as Area]}
          </PageHeading>
          {area === "uebersicht" && <Overview base={base} data={data} db={db} canEdit={isLead} isLead={can(here, "tournament", "update")} withHall={!!info.checkedOutTo || info.hall?.state === "active"} />}
          {area === "mannschaften" && teams(true)}
          {area === "modus" && mode}
          {area === "schiedsrichter" && (
            <RefereesSection
              tournamentId={id}
              db={db}
              referees={data.referees}
              teams={data.teams}
              games={data.games}
              begun={data.begun}
              canEdit={can(roles, "referee", "create")}
            />
          )}
          {area === "spielplan" && schedule(false)}
          {area === "tabelle" && <StandingsSection rules={data.rules} teams={data.teams} games={data.games} results={data.results} groups={data.groups} order={data.order} deciding={can(roles, "setting", "update") ? { db, tournamentId: id, doc: data.orderDoc, competition: data.competitionDoc } : undefined} earlier={data.competition?.earlier} scorers={moduleOn(data.modules, "protocol") ? scorerList(data.events, data.players) : undefined} />}
          {area === "regeln" && rules(false)}
          {area === "zugriff" && <AccessSection tournamentId={id} before={<PublicSettingsForm info={info} data={data} db={db} canEdit={can(here, "setting", "update")} />} />}
        </>
      )}
      <SyncStatus state={sync} />
    </>
  );
}
