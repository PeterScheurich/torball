import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api, errorText } from "../../api.ts";
import { useAuth } from "../../auth.tsx";
import { t } from "../../i18n.ts";
import { SaveNotice, useNotice } from "../SaveNotice.tsx";
import { HelperLinks } from "./HelperLinks.tsx";

/** Roles for people with an account. Recording results and protocols needs none (HelperLinks). */
const ACCOUNT_ROLES = ["lead", "reader"] as const;

interface Person {
  userId: string;
  name: string;
  email: string;
}
interface Member extends Person {
  role: string;
}

export function AccessSection({ tournamentId, before }: { tournamentId: string; before: ReactNode }) {
  const [members, setMembers] = useState<Member[]>([]);
  const [people, setPeople] = useState<Person[] | null>(null);
  const { me } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const { message, announce } = useNotice();
  const load = () => api<Member[]>("GET", `/tournaments/${tournamentId}/members`).then(setMembers).catch(() => {});
  useEffect(() => {
    void load();
    api<Person[]>("GET", `/tournaments/${tournamentId}/candidates`).then(setPeople).catch((err) => setError(errorText(err, t.errors)));
  }, [tournamentId]);

  const fail = (err: unknown) => setError(errorText(err, t.errors));

  async function grant(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries(new FormData(form)) as { userId: string; role: string };
    setError(null);
    try {
      const r = await api<{ name: string; role: string }>("PUT", `/tournaments/${tournamentId}/members`, f);
      form.reset();
      announce(t.tournament.granted(r.name, t.roles[r.role] ?? r.role));
      await load();
    } catch (err) {
      fail(err);
    }
  }

  async function remove(m: Member) {
    if (!window.confirm(`${t.tournament.remove(m.name)}?`)) return;
    setError(null);
    try {
      await api("DELETE", `/tournaments/${tournamentId}/members/${encodeURIComponent(m.userId)}`);
      announce(t.tournament.removed(m.name));
      await load();
    } catch (err) {
      fail(err);
    }
  }

  return (
    <>
      {before}
      <HelperLinks tournamentId={tournamentId} />
      <h3>{t.tournament.accountsTitle}</h3>
      <p>
        {t.tournament.accessIntro} {me?.globalRole !== "admin" && t.tournament.whoIsListed}
      </p>
      <ul className="list">
        {members.map((m) => (
          <li key={m.userId}>
            {m.name} · {t.roles[m.role] ?? m.role}{" "}
            <button type="button" className="button-delete" aria-label={t.tournament.remove(m.name)} onClick={() => void remove(m)}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={grant} className="inline-form" aria-label={t.tournament.grant}>
        <div className="field">
          <label htmlFor="member-person">{t.tournament.memberPerson}</label>
          <select id="member-person" name="userId" required defaultValue="" disabled={!people?.length}>
            <option value="">{people && !people.length ? t.tournament.nobodyListed : t.teams.choose}</option>
            {people?.map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.name} ({p.email})
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="member-role">{t.tournament.memberRole}</label>
          <select id="member-role" name="role" defaultValue="lead">
            {ACCOUNT_ROLES.map((r) => (
              <option key={r} value={r}>
                {t.roles[r]}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" disabled={!people?.length}>{t.tournament.grant}</button>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
      <SaveNotice message={message} />
    </>
  );
}
