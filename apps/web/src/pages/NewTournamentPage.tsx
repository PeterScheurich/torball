import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, errorText, type TournamentSummary } from "../api.ts";
import { PageHeading } from "../components/PageHeading.tsx";
import { createNextMatchday } from "../data/matchdays.ts";
import { formatDate } from "../format.ts";
import { t } from "../i18n.ts";

/** Step 1 of setting up a tournament. From step 2 on the tournament exists and the steps live in it. */
export function NewTournamentPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [search] = useSearchParams();
  // Only a closed tournament: its results no longer change.
  const [all, setAll] = useState<TournamentSummary[]>([]);
  const closed = all.filter((x) => x.closed);
  const open = all.filter((x) => !x.closed);
  const [from, setFrom] = useState(search.get("von") ?? "");
  useEffect(() => {
    void api<TournamentSummary[]>("GET", "/tournaments").then(setAll, () => {});
  }, []);
  const source = closed.find((x) => x.id === from);

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as { name: string; date: string; venue?: string; mirror?: string };
    const { name, date } = f;
    setError(null);
    setBusy(true);
    try {
      const id = from ? await createNextMatchday(from, { name, date, venue: f.venue }, !!f.mirror) : (await api<TournamentSummary>("POST", "/tournaments", { name, date })).id;
      // replace: "back" in the browser must not lead to a form that would create a second one.
      navigate(`/t/${id}/einrichten/regeln`, { replace: true });
    } catch (err) {
      setError(errorText(err, t.errors));
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeading>{t.tournaments.create}</PageHeading>
      <p>{t.wizard.step(1, 4, t.wizard.steps.angaben)}</p>
      <form onSubmit={create} className="narrow">
        {all.length > 0 && (
          <div className="field">
            <label htmlFor="t-from">{t.competition.kind}</label>
            <select id="t-from" value={source ? from : ""} aria-describedby="t-from-hint" onChange={(e) => setFrom(e.currentTarget.value)}>
              <option value="">{t.competition.fresh}</option>
              {closed.map((x) => (
                <option key={x.id} value={x.id}>{t.competition.after([x.name, formatDate(x.date)].filter(Boolean).join(", "))}</option>
              ))}
            </select>
            <p id="t-from-hint">{source ? t.competition.copied : open.length > 0 && t.competition.onlyClosed(open.map((x) => x.name).join(", "))}</p>
          </div>
        )}
        {source && (
          <div className="check">
            <input type="checkbox" id="t-mirror" name="mirror" defaultChecked />
            <label htmlFor="t-mirror">{t.competition.mirror}</label>
          </div>
        )}
        <div className="field">
          <label htmlFor="t-name">{t.tournaments.name}</label>
          <input id="t-name" name="name" required maxLength={120} />
        </div>
        <div className="field">
          <label htmlFor="t-date">{t.tournaments.date}</label>
          <input id="t-date" name="date" type="date" aria-describedby="t-date-hint" />
          <p id="t-date-hint">{t.wizard.dateHint}</p>
        </div>
        {source && (
          <div className="field">
            <label htmlFor="t-venue">{t.basics.venue}</label>
            <input id="t-venue" name="venue" maxLength={200} />
          </div>
        )}
        {error && <p role="alert" className="error">{error}</p>}
        <div className="wizard-actions">
          <Link to="/" className="button-link button-secondary">
            {t.wizard.cancel}
          </Link>
          <button type="submit" disabled={busy}>
            {t.wizard.createAndNext}
          </button>
        </div>
      </form>
    </>
  );
}
