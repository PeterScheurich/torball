import { useState } from "react";
import { Link } from "react-router-dom";
import { ids, publicParts, type PublicPart, type PublicSettings, type SettingDoc } from "@tt/shared";
import type { TournamentInfo } from "../../api.ts";
import { copyField } from "../../copy.ts";
import { hallUrl, publicUrl } from "../../data/publicPage.ts";
import type { TournamentDb } from "../../data/tournamentDb.ts";
import type { TournamentData } from "../../data/useTournament.ts";
import { t } from "../../i18n.ts";
import { FoldedQrCode } from "../QrCode.tsx";
import { SaveNotice, useNotice } from "../SaveNotice.tsx";

/** What people without an account may see, and the link to it. */
export function PublicSettingsForm({ info, data, db, canEdit }: { info: TournamentInfo; data: TournamentData; db: TournamentDb; canEdit: boolean }) {
  const { message, announce } = useNotice();
  const [error, setError] = useState<string | null>(null);
  const released = data.publicDoc?.value ?? {};
  const parts = publicParts(data.modules, data.competition);
  const any = parts.some((p) => released[p]);
  const url = publicUrl(info);
  const inHall = hallUrl(info);

  async function set(part: PublicPart, on: boolean) {
    setError(null);
    try {
      await db.save<SettingDoc<PublicSettings>>({
        ...(data.publicDoc ?? { _id: ids.public, docType: "setting", tournamentId: info.id }),
        value: { ...released, [part]: on },
      } as SettingDoc<PublicSettings>);
      announce(t.publicPage.changed(t.publicPage.parts[part].name, on));
    } catch {
      setError(t.errors.generic);
    }
  }

  return (
    <section aria-labelledby="public-heading">
      <h3 id="public-heading">{t.publicPage.title}</h3>
      <p>{t.publicPage.intro}</p>
      <fieldset disabled={!canEdit} className="plain-fieldset">
        <legend className="visually-hidden">{t.publicPage.title}</legend>
        {parts.map((p) => (
          <div key={p} className="check">
            <input type="checkbox" id={`public-${p}`} checked={released[p] === true} aria-describedby={`public-${p}-hint`} onChange={(e) => void set(p, e.currentTarget.checked)} />
            <div>
              <label htmlFor={`public-${p}`}>{t.publicPage.parts[p].name}</label>
              <span id={`public-${p}-hint`} className="note">{t.publicPage.parts[p].hint}</span>
            </div>
          </div>
        ))}
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
      <SaveNotice message={message} />
      {any && (
        <div className="panel">
          <p>
            <Link to={`/oeffentlich/${info.id}`}>{t.publicPage.open}</Link>
          </p>
          {url ? (
            <>
              <FoldedQrCode title={t.publicPage.qrTitle} text={url} label={t.publicPage.qrLabel} fileName="qr-code-turnierseite" />
              <div className="field">
                <label htmlFor="public-url">{t.helpers.link}</label>
                <input id="public-url" className="link-field" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
              </div>
              {inHall && <p>{t.publicPage.inHall(inHall)}</p>}
              <div className="dialog-actions">
                <button
                  type="button"
                  aria-label={t.publicPage.copy}
                  onClick={() => {
                    setError(null);
                    void copyField(document.getElementById("public-url") as HTMLInputElement).then((ok) => (ok ? announce(t.publicPage.copied) : setError(t.helpers.copyFailed)));
                  }}
                >
                  {t.helpers.copy}
                </button>
              </div>
            </>
          ) : (
            <p>{t.helpers.notReachable}</p>
          )}
        </div>
      )}
    </section>
  );
}
