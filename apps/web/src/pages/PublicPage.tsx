import { useEffect, useState } from "react";
import { Link, Navigate, NavLink, useLocation, useParams } from "react-router-dom";
import { withDefaults, type PublicPart, type PublicView } from "@tt/shared";
import { api, ApiError } from "../api.ts";
import { Facts, RulesList } from "../components/tournament/RulesList.tsx";
import { PublicSchedule } from "../components/tournament/PublicSchedule.tsx";
import { StandingsSection } from "../components/tournament/StandingsSection.tsx";
import { PageHeading } from "../components/PageHeading.tsx";
import { formatDate } from "../format.ts";
import { t } from "../i18n.ts";

const EVERY = 15_000;
const AS_LIST = "tt-as-list";

/** The view from the server, kept up to date while somebody is looking. */
function usePublicView(id: string) {
  const [view, setView] = useState<PublicView | null>(null);
  const [problem, setProblem] = useState<"gone" | "offline" | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      api<PublicView>("GET", `/public/tournaments/${id}`).then(
        (v) => {
          if (!alive) return;
          setView(v);
          setProblem(null);
        },
        (err) => {
          if (!alive) return;
          const gone = err instanceof ApiError && err.status === 404;
          if (gone) setView(null);
          setProblem(gone ? "gone" : "offline");
        },
      );
    };
    load();
    const timer = window.setInterval(load, EVERY);
    document.addEventListener("visibilitychange", load);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [id]);
  return { view, problem };
}

type Area = "info" | "spielplan" | "tabelle" | "regeln";
const areasOf = (parts: PublicPart[]): Area[] => [
  ...(parts.includes("info") ? (["info"] as const) : []),
  ...(parts.includes("schedule") || parts.includes("results") ? (["spielplan"] as const) : []),
  ...(parts.includes("results") || parts.includes("scorers") ? (["tabelle"] as const) : []),
  ...(parts.includes("rules") ? (["regeln"] as const) : []),
];

/** What everybody can see of a tournament without an account. */
export function PublicPage() {
  const { id = "", area } = useParams();
  // The filters of the schedule stay chosen while looking at the table.
  const { search } = useLocation();
  const { view, problem } = usePublicView(id);
  const [asList, setAsList] = useState(() => localStorage.getItem(AS_LIST) === "1");
  const name = view?.name;
  const title = t.publicPage.areas[area as Area];
  useEffect(() => {
    if (name) document.title = `${title ? `${title} – ` : ""}${name}`;
    return () => {
      document.title = t.appName;
    };
  }, [name, title]);

  if (problem === "gone")
    return (
      <>
        <PageHeading>{t.publicPage.title}</PageHeading>
        <p>{t.publicPage.gone}</p>
        <p>
          <Link to="/">{t.publicPage.toList}</Link>
        </p>
      </>
    );
  if (!view) return problem ? <p role="alert" className="error">{t.errors.network}</p> : <p>{t.loading}</p>;

  const areas = areasOf(view.parts);
  if (!areas.includes(area as Area)) return <Navigate to={`/oeffentlich/${id}/${areas.includes("spielplan") && !areas.includes("info") ? "spielplan" : areas[0]}`} replace />;
  const rules = withDefaults(view.rules);
  const results = new Map((view.results ?? []).map((r) => [r.gameId, r]));

  return (
    <>
      <div className="tournament-head">
        <h1>{view.name}</h1>
        {(view.date || view.closed) && <p>{[formatDate(view.date), view.closed && t.publicPage.closed].filter(Boolean).join(" · ")}</p>}
      </div>
      <nav className="tabs" aria-label={t.areasLabel}>
        {areas.map((a) => (
          <NavLink key={a} to={{ pathname: `/oeffentlich/${id}/${a}`, search }}>
            {t.publicPage.areas[a]}
          </NavLink>
        ))}
      </nav>
      <div role="status">{problem === "offline" && <p className="hint-box">{t.publicPage.offline}</p>}</div>
      <PageHeading level={2} key={area}>
        {title}
      </PageHeading>

      {(area === "spielplan" || area === "tabelle") && (
        <div className="check no-print">
          <input
            type="checkbox"
            id="as-list"
            checked={asList}
            onChange={(e) => {
              setAsList(e.currentTarget.checked);
              if (e.currentTarget.checked) localStorage.setItem(AS_LIST, "1");
              else localStorage.removeItem(AS_LIST);
            }}
          />
          <label htmlFor="as-list">{t.publicPage.list.choose}</label>
        </div>
      )}
      {area === "info" && (
        <>
          <Facts rows={[[t.basics.venue, view.info?.venue], [t.basics.address, view.info?.address], [t.basics.contact, view.info?.contact]]} />
          {view.info?.notes && <p className="free-text">{view.info.notes}</p>}
          <h3>{t.areas.mannschaften}</h3>
          {view.teams.length === 0 ? <p>{t.tournament.noTeams}</p> : (
            <ul className="list">
              {view.teams.map((x) => (
                <li key={x._id}>{[x.name, x.state].filter(Boolean).join(", ")}</li>
              ))}
            </ul>
          )}
        </>
      )}
      {area === "spielplan" && (view.games?.length ? <PublicSchedule view={view} games={view.games} results={view.results && results} asList={asList} /> : <p>{t.schedule.none}</p>)}
      {area === "tabelle" &&
        (view.results ? (
          <StandingsSection rules={rules} teams={view.teams} games={view.games ?? []} results={results} groups={view.groups} order={view.order} earlier={view.earlier} scorers={view.scorers} simple asList={asList} />
        ) : (
          <StandingsSection rules={rules} teams={view.teams} games={[]} results={results} scorers={view.scorers} scorersOnly asList={asList} />
        ))}
      {area === "regeln" && <RulesList rules={rules} protocol={!!view.protocol} />}
      <p className="no-print">
        <button type="button" className="button-secondary" onClick={() => window.print()}>
          {t.print.button}
        </button>
      </p>
    </>
  );
}
