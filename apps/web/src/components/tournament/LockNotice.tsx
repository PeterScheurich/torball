import { useState } from "react";
import { api, errorText, type TournamentInfo } from "../../api.ts";
import { useAuth } from "../../auth.tsx";
import { t } from "../../i18n.ts";
import { SaveNotice, useNotice } from "../SaveNotice.tsx";

/** Says who holds the tournament (hall server or central server) and offers the way back. */
export function LockNotice({ tournamentId, info, onChanged }: { tournamentId: string; info: TournamentInfo; onChanged(): void }) {
  const { me } = useAuth();
  const { message, announce } = useNotice();
  const [error, setError] = useState<string | null>(null);

  async function run(path: string, method: string, confirmText: string, done: (r: { releasedCentrally?: boolean }) => string) {
    if (!window.confirm(confirmText)) return;
    setError(null);
    try {
      const r = await api<{ releasedCentrally?: boolean }>(method, path);
      announce(done(r));
      onChanged();
    } catch (err) {
      setError(errorText(err, t.errors));
    }
  }

  return (
    <div className="lock-notice">
      {info.checkedOutTo && (
        <>
          <p role="status">{t.lock.checkedOut(info.checkedOutTo.name)}</p>
          {info.role === "lead" && (
            <button
              type="button"
              className="button-delete"
              onClick={() => void run(`/tournaments/${tournamentId}/checkout`, "DELETE", t.lock.forceConfirm, () => t.lock.forceDone)}
            >
              {t.lock.forceRelease}
            </button>
          )}
        </>
      )}
      {info.hall?.state === "active" && (
        <>
          <p role="status">{t.lock.hallActive(info.hall.server)}</p>
          {me?.globalRole === "admin" && (
            <button
              type="button"
              onClick={() =>
                void run(`/link/release/${tournamentId}`, "POST", t.lock.giveBackConfirm, (r) =>
                  r.releasedCentrally ? t.lock.releasedCentrally : t.lock.givenBack,
                )
              }
            >
              {t.lock.giveBack}
            </button>
          )}
        </>
      )}
      {info.hall?.state === "released" && <p role="status">{t.lock.released}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <SaveNotice message={message} />
    </div>
  );
}

