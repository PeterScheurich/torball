import { useState } from "react";
import type { TournamentDoc } from "@tt/shared";
import type { TournamentDb } from "../../data/tournamentDb.ts";
import { t } from "../../i18n.ts";
import { SaveNotice, useNotice } from "../SaveNotice.tsx";

type Key = "name" | "date" | "venue" | "address" | "contact" | "notes";

/** The basic data, saved when a field is left. While setting up, the first three are enough. */
export function BasicsForm({ doc, db, all }: { doc: TournamentDoc; db: TournamentDb; all?: boolean }) {
  const { message, announce } = useNotice();
  const [error, setError] = useState<string | null>(null);

  async function save(key: Key, raw: string, label: string) {
    const value = raw.trim();
    if (key === "name" && !value) return setError(t.basics.nameMissing);
    setError(null);
    if ((doc[key] ?? "") === value) return;
    const { [key]: _old, ...rest } = doc;
    try {
      await db.save<TournamentDoc>({ ...rest, ...(value ? { [key]: value } : {}) } as TournamentDoc);
      announce(t.rules.saved(label));
    } catch {
      setError(t.errors.generic);
    }
  }

  return (
    <div className="narrow">
      <div className="field">
        <label htmlFor="b-name">{t.tournaments.name}</label>
        <input
          id="b-name"
          required
          maxLength={120}
          defaultValue={doc.name}
          key={`name-${doc.name}`}
          aria-invalid={!!error}
          aria-describedby={error ? "b-error" : undefined}
          onBlur={(e) => void save("name", e.currentTarget.value, t.tournaments.name)}
        />
      </div>
      {error && <p role="alert" className="error" id="b-error">{error}</p>}
      <div className="field">
        <label htmlFor="b-date">{t.tournaments.date}</label>
        <input id="b-date" type="date" defaultValue={doc.date} key={`date-${doc.date}`} onBlur={(e) => void save("date", e.currentTarget.value, t.tournaments.date)} />
      </div>
      <div className="field">
        <label htmlFor="b-venue">{t.basics.venue}</label>
        <input id="b-venue" maxLength={200} defaultValue={doc.venue} key={`venue-${doc.venue}`} onBlur={(e) => void save("venue", e.currentTarget.value, t.basics.venue)} />
      </div>
      {all && (
        <>
          <div className="field">
            <label htmlFor="b-address">{t.basics.address}</label>
            <textarea id="b-address" rows={3} maxLength={1000} defaultValue={doc.address} key={`address-${doc.address}`} onBlur={(e) => void save("address", e.currentTarget.value, t.basics.address)} />
          </div>
          <div className="field">
            <label htmlFor="b-contact">{t.basics.contact}</label>
            <input id="b-contact" maxLength={300} aria-describedby="b-contact-hint" defaultValue={doc.contact} key={`contact-${doc.contact}`} onBlur={(e) => void save("contact", e.currentTarget.value, t.basics.contact)} />
            <span id="b-contact-hint" className="note">{t.basics.contactHint}</span>
          </div>
          <div className="field">
            <label htmlFor="b-notes">{t.basics.notes}</label>
            <textarea id="b-notes" rows={4} maxLength={4000} defaultValue={doc.notes} key={`notes-${doc.notes}`} onBlur={(e) => void save("notes", e.currentTarget.value, t.basics.notes)} />
          </div>
        </>
      )}
      <SaveNotice message={message} />
    </div>
  );
}
