import { useState } from "react";
import { checkTournament } from "@tt/shared";
import type { TournamentData } from "../../data/useTournament.ts";
import { t } from "../../i18n.ts";

/** A look over the tournament before the day. It only points things out and blocks nothing. */
export function TournamentCheck({ data }: { data: TournamentData }) {
  const [open, setOpen] = useState(false);
  const checks = checkTournament(data);
  const bad = checks.filter((c) => !c.ok);
  return (
    <>
      <h3>{t.check.title}</h3>
      <button type="button" className="button-secondary" aria-expanded={open} aria-controls="check-result" onClick={() => setOpen(!open)}>
        {t.check.button}
      </button>
      <div id="check-result" role="status">
        {open && (
          <>
            <p>{bad.length ? t.check.found(bad.length) : t.check.allFine}</p>
            <ul className="list">
              {[...bad, ...checks.filter((c) => c.ok)].map((c) => (
                <li key={c.id}>
                  {c.ok ? "✓ " : "⚠ "}
                  {c.ok ? t.check.ok[c.id] : t.check.bad[c.id]}
                  {c.teams.length > 0 && `: ${c.teams.join(", ")}`}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}
