import { useState, type FormEvent } from "react";
import { CLASSIFICATIONS, newId, squadProblems, type Classification, type EventDoc, type PlayerDoc, type Rules, type TeamDoc } from "@tt/shared";
import type { TournamentDb } from "../../data/tournamentDb.ts";
import { t } from "../../i18n.ts";
import { SaveNotice, useNotice } from "../SaveNotice.tsx";

const fullName = (p: PlayerDoc) => [p.firstName, p.lastName].filter(Boolean).join(" ");

const statusOf = (p: PlayerDoc) => (p.sighted ? "sighted" : (p.classification ?? ""));
const statusFields = (status: string): Pick<PlayerDoc, "sighted" | "classification"> =>
  status === "sighted" ? { sighted: true } : status ? { classification: status as Classification } : {};

/** A team's squad, folded by default (a native details element: keyboard and screen reader for free). */
export function Squad({ team, players, events, begun, rules, db, canEdit }: { team: TeamDoc; players: PlayerDoc[]; events: EventDoc[]; begun: boolean; rules: Rules; db: TournamentDb; canEdit: boolean }) {
  const { message, announce } = useNotice();
  const [error, setError] = useState<string | null>(null);
  const prefix = `squad-${team._id.replace(/[^a-z0-9]/gi, "")}`;

  // The software warns, the lead decides: nothing is refused. A missing classification is not
  // mentioned here, it is simply not entered yet ("Check tournament" lists it).
  const problems = squadProblems(rules, players).filter((id) => id !== "classification");
  const counts: Partial<Record<(typeof problems)[number], string>> = {
    squadSize: t.players.allowed(players.length, rules.maxPlayers),
    sighted: t.players.allowed(players.filter((p) => p.sighted).length, rules.maxSighted),
  };

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries(new FormData(form)) as { number: string; firstName: string; lastName: string; status: string };
    const lastName = f.lastName.trim();
    if (!lastName) return;
    const number = f.number ? Number(f.number) : undefined;
    if (number !== undefined && (!Number.isInteger(number) || number < 0 || number > 99)) return setError(t.players.numberInvalid);
    setError(null);
    const p: PlayerDoc = {
      _id: `player:${newId()}`,
      docType: "player",
      tournamentId: team.tournamentId,
      teamId: team._id,
      lastName,
      ...(f.firstName.trim() ? { firstName: f.firstName.trim() } : {}),
      ...(number !== undefined ? { number } : {}),
      ...statusFields(f.status),
    };
    await db.save(p);
    form.reset();
    (form.elements.namedItem("number") as HTMLInputElement).focus();
    announce(t.players.added(fullName(p)));
  }

  async function setCoach(i: number, name: string) {
    if ((team.coaches?.[i] ?? "") === name) return;
    const coaches = [0, 1, 2].map((n) => (n === i ? name : (team.coaches?.[n] ?? "")));
    await db.save<TeamDoc>({ ...team, coaches });
    announce(t.teams.coachSaved);
  }

  async function setStatus(p: PlayerDoc, status: string) {
    const { sighted: _s, classification: _c, ...rest } = p;
    await db.save<PlayerDoc>({ ...rest, ...statusFields(status) });
    announce(t.players.statusSaved(fullName(p)));
  }

  // One choice for both: somebody sighted has no classification.
  const options = (
    <>
      <option value="">{rules.classification ? t.players.statusOpen : t.players.notSighted}</option>
      {rules.classification && CLASSIFICATIONS.map((c) => <option key={c} value={c}>{c === "AB" ? t.players.certificate : c}</option>)}
      <option value="sighted">{t.players.sighted}</option>
    </>
  );

  async function remove(p: PlayerDoc) {
    // Match reports and the list of scorers take the name from here.
    if (events.some((e) => e.player === p._id || e.playerOut === p._id || e.players?.includes(p._id))) return setError(t.players.recorded(fullName(p)));
    setError(null);
    if (!window.confirm(`${t.players.remove(fullName(p))}?`)) return;
    await db.save({ ...p, _deleted: true });
    announce(t.players.removed(fullName(p)));
  }

  return (
    <details className="squad">
      <summary>
        {t.players.squad(team.name, players.length)}
        {problems.length > 0 && <strong> ⚠ {t.players.look}</strong>}
      </summary>
      {/* Only a hint (spec 5.3): the lead may allow a late entry. */}
      {begun && canEdit && <p id={`${prefix}-late`} className="hint-box">{t.players.late}</p>}
      {players.length === 0 ? (
        <p>{t.players.none}</p>
      ) : (
        <ul className="list">
          {players.map((p) => (
            <li key={p._id}>
              {p.number !== undefined && <span>{p.number} · </span>}
              {fullName(p)}{" "}
              {canEdit ? (
                <select aria-label={t.players.statusOf(fullName(p))} value={statusOf(p)} onChange={(e) => void setStatus(p, e.currentTarget.value)}>
                  {options}
                </select>
              ) : (
                statusOf(p) && `(${p.sighted ? t.players.sighted : p.classification}) `
              )}{" "}
              {canEdit && (
                <button type="button" className="button-delete" aria-label={t.players.remove(fullName(p))} onClick={() => void remove(p)}>
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <form onSubmit={add} className="inline-form" aria-label={t.players.squad(team.name, players.length)}>
          <div className="field field-narrow">
            <label htmlFor={`${prefix}-number`}>{t.players.number}</label>
            <input id={`${prefix}-number`} name="number" type="number" min={0} max={99} inputMode="numeric" />
          </div>
          <div className="field">
            <label htmlFor={`${prefix}-first`}>{t.players.firstName}</label>
            <input id={`${prefix}-first`} name="firstName" maxLength={60} />
          </div>
          <div className="field">
            <label htmlFor={`${prefix}-last`}>{t.players.lastName}</label>
            <input id={`${prefix}-last`} name="lastName" required maxLength={60} />
          </div>
          <div className="field">
            <label htmlFor={`${prefix}-status`}>{rules.classification ? t.players.classification : t.players.sight}</label>
            <select id={`${prefix}-status`} name="status">{options}</select>
          </div>
          <button type="submit" aria-describedby={begun ? `${prefix}-late` : undefined}>{t.players.add}</button>
        </form>
      )}
      {/* Below the form, so that the fields for the next player stay where they are. */}
      <div role="status">
        {problems.map((id) => (
          <p key={id} className="warning">
            ⚠ {t.check.bad[id]}
            {counts[id] && ` (${counts[id]})`}
          </p>
        ))}
      </div>
      {canEdit ? (
        <div className="inline-form">
          {[0, 1, 2].map((i) => (
            <div className="field" key={i}>
              <label htmlFor={`${prefix}-coach-${i}`}>{t.teams.coach(i + 1)}</label>
              <input id={`${prefix}-coach-${i}`} maxLength={120} defaultValue={team.coaches?.[i]} key={team.coaches?.[i] ?? ""} onBlur={(e) => void setCoach(i, e.currentTarget.value.trim())} />
            </div>
          ))}
        </div>
      ) : (
        !!team.coaches?.filter(Boolean).length && <p>{t.teams.coaches(team.coaches.filter(Boolean).join(", "))}</p>
      )}
      {error && <p role="alert" className="error">{error}</p>}
      <SaveNotice message={message} />
    </details>
  );
}
