import { useNavigate } from "react-router-dom";
import type { SyncState } from "../data/tournamentDb.ts";
import { useAuth } from "../auth.tsx";
import { t } from "../i18n.ts";

/**
 * Shows whether this device's changes are on the server. Not colour alone: every state has its text.
 * The status line is a live region; a rejection is an alert.
 */
export function SyncStatus({ state }: { state: SyncState }) {
  const { me, setMe } = useAuth();
  const navigate = useNavigate();
  const text = !state.online
    ? t.sync.offline + (state.pending ? " " + t.sync.pending(state.pending) : "")
    : state.pending
      ? t.sync.pending(state.pending)
      : t.sync.synced;
  return (
    <div className="sync">
      {state.signedOut && (
        <div role="alert" className="hint-box">
          <p>{t.sync.signedOut}</p>
          {/* Helpers type the code again. Others get the sign-in page at this address and continue here. */}
          <button type="button" onClick={() => (me?.helper ? navigate("/helfer") : setMe(null))}>
            {t.sync.signIn}
          </button>
        </div>
      )}
      <p role="status" className={state.online && !state.pending ? "sync-ok" : "sync-wait"}>
        {text}
      </p>
      {state.rejected.length > 0 && (
        <p role="alert" className="sync-rejected">
          {t.sync.rejected(state.rejected.length)}{" "}
          {/* The server's reason for a full tournament (apps/server/src/app.ts) gets its own hint. */}
          {state.rejected.some((r) => r.reason === "the tournament is full") ? t.sync.full : t.sync.rejectedHint}
        </p>
      )}
    </div>
  );
}
