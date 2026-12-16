import { ids, MODULES, type Module, type ModuleSettings, type SettingDoc } from "@tt/shared";
import { useState } from "react";
import type { TournamentDb } from "../../data/tournamentDb.ts";
import { t } from "../../i18n.ts";
import { SaveNotice, useNotice } from "../SaveNotice.tsx";

/** It decides how games are recorded: fixed once the first game has begun. */
const FIXED: readonly Module[] = ["protocol"];

/** Which optional parts this tournament uses. */
export function ModulesForm(props: { tournamentId: string; db: TournamentDb; modules: ModuleSettings; doc?: SettingDoc<ModuleSettings>; started: boolean }) {
  const { message, announce } = useNotice();
  const [error, setError] = useState<string | null>(null);

  async function set(module: Module, on: boolean) {
    setError(null);
    try {
      await props.db.save<SettingDoc<ModuleSettings>>({
        ...(props.doc ?? { _id: ids.modules, docType: "setting", tournamentId: props.tournamentId, value: {} }),
        value: { ...props.modules, [module]: on },
      });
      announce(t.modules.changed(t.modules[module].name, on));
    } catch {
      setError(t.errors.generic);
    }
  }

  return (
    <>
      {props.started && <p>{t.modules.locked}</p>}
      {MODULES.map((m) => (
        <div key={m} className="check">
          <input type="checkbox" id={`module-${m}`} checked={props.modules[m] === true} disabled={props.started && FIXED.includes(m)} aria-describedby={`module-${m}-hint`} onChange={(e) => void set(m, e.currentTarget.checked)} />
          <div>
            <label htmlFor={`module-${m}`}>{t.modules[m].name}</label>
            <span id={`module-${m}-hint`} className="note">{t.modules[m].hint}</span>
          </div>
        </div>
      ))}
      {error && <p role="alert" className="error">{error}</p>}
      <SaveNotice message={message} />
    </>
  );
}
