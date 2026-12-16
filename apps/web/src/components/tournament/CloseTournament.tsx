import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { ResultDoc, TournamentDoc } from "@tt/shared";
import { api, errorText } from "../../api.ts";
import type { TournamentData } from "../../data/useTournament.ts";
import type { TournamentDb } from "../../data/tournamentDb.ts";
import { formatDate } from "../../format.ts";
import { t } from "../../i18n.ts";
import { SaveNotice, useNotice } from "../SaveNotice.tsx";

/** Close a finished tournament, open it again, or move it to the trash. Lead only. */
export function CloseTournament({ data, db, withHall }: { data: TournamentData; db: TournamentDb; withHall: boolean }) {
  const navigate = useNavigate();
  const { message, announce } = useNotice();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const doc = data.tournament!;
  const missing = data.games.filter((g) => !data.results.has(g._id) || data.results.get(g._id)!.live).length;

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorText(err, t.errors));
    } finally {
      setBusy(false);
    }
  }

  const close = () =>
    run(async () => {
      for (const r of data.entered.values()) if (!r.final) await db.save<ResultDoc>({ ...r, final: true });
      await db.save<TournamentDoc>({ ...doc, closedAt: new Date().toISOString() });
      announce(t.closing.closed);
    });

  const reopen = () =>
    run(async () => {
      const { closedAt: _gone, ...open } = doc;
      await db.save<TournamentDoc>(open);
      announce(t.closing.reopened);
    });

  function remove() {
    if (!window.confirm(t.trash.confirm(doc.name))) return;
    void run(async () => {
      await api("DELETE", `/tournaments/${doc.tournamentId}`);
      navigate("/papierkorb", { state: { removed: doc.name } });
    });
  }

  return (
    <>
      <h3>{t.closing.title}</h3>
      {doc.closedAt ? (
        <p>{t.closing.isClosed(formatDate(doc.closedAt.slice(0, 10)))}</p>
      ) : (
        <p>{data.games.length === 0 ? t.closing.noPlan : missing ? t.closing.missing(missing) : t.closing.intro}</p>
      )}
      <div className="row-actions">
        {doc.closedAt ? (
          <>
            <Link to={`/neu?von=${doc.tournamentId}`} className="button-link button-secondary">
              {t.competition.next}
            </Link>
            <button type="button" className="button-secondary" disabled={busy} onClick={() => void reopen()}>
              {t.closing.reopen}
            </button>
          </>
        ) : (
          <button type="button" className="button-secondary" disabled={busy || missing > 0 || data.games.length === 0} onClick={() => void close()}>
            {t.closing.close}
          </button>
        )}
        {!withHall && (
          <button type="button" className="button-delete" disabled={busy} onClick={remove}>
            {t.trash.move}
          </button>
        )}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <SaveNotice message={message} />
    </>
  );
}
