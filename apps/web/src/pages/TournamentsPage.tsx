import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, isReadOnlyHere, NetworkError, type TournamentSummary } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { PageHeading } from "../components/PageHeading.tsx";
import { TournamentList } from "../components/TournamentList.tsx";
import { t } from "../i18n.ts";

interface PublicEntry {
  id: string;
  name: string;
  date?: string;
  venue?: string;
  closed: boolean;
  started?: boolean;
}

export function TournamentsPage() {
  const [list, setList] = useState<TournamentSummary[] | null>(() => {
    const cached = localStorage.getItem("tt-tournaments");
    return cached ? (JSON.parse(cached) as TournamentSummary[]) : null;
  });
  const { me } = useAuth();
  const [error, setError] = useState<string | null>(null);

  // Public tournaments of others: without them, signing in would make what every guest sees disappear.
  const [publicOnes, setPublicOnes] = useState<PublicEntry[]>([]);

  const load = () =>
    api<TournamentSummary[]>("GET", "/tournaments")
      .then((l) => {
        localStorage.setItem("tt-tournaments", JSON.stringify(l));
        setList(l);
      })
      .catch((e) => setError(e instanceof NetworkError ? t.errors.network : (e as Error).message));

  useEffect(() => {
    void load();
    // Only an addition: without a connection the part is simply missing, the own list says why.
    api<PublicEntry[]>("GET", "/public/tournaments").then(setPublicOnes, () => {});
  }, []);
  const others = list ? publicOnes.filter((p) => !list.some((own) => own.id === p.id)) : [];

  return (
    <>
      <PageHeading>{t.tournaments.title}</PageHeading>
      {/* Only on a server reached by https, so not in a hall or on a single computer. */}
      {me?.globalRole === "admin" && me.totp === false && location.protocol === "https:" && (
        <p className="hint-box">
          {t.twoFactor.adminHint} <Link to="/mein-konto">{t.nav.account}</Link>
        </p>
      )}
      <p>
        <Link to="/neu" className="button-link">
          {t.tournaments.submit}
        </Link>
      </p>
      {list === null ? (
        <p>{t.loading}</p>
      ) : list.length === 0 ? (
        <p>{t.tournaments.none}</p>
      ) : (
        <TournamentList
          overdue
          entries={list.map((x) => ({
            ...x,
            to: `/t/${x.id}`,
            notes: [t.roles[x.role] ?? x.role, ...(isReadOnlyHere(x) ? [t.lock.readOnlyTag] : [])],
          }))}
        />
      )}
      <p>
        <Link to="/papierkorb">{t.trash.title}</Link>
      </p>
      {others.length > 0 && (
        <section aria-labelledby="other-tournaments">
          <h2 id="other-tournaments">{t.tournaments.others}</h2>
          <p>{t.tournaments.othersIntro}</p>
          <TournamentList below={t.tournaments.others} entries={others.map((x) => ({ ...x, to: `/oeffentlich/${x.id}`, notes: [] }))} />
        </section>
      )}
      {error && <p role="alert" className="error">{error}</p>}
    </>
  );
}
