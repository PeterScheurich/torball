import { useRef, useState, type FormEvent } from "react";
import { gameNumbers, newId, proposeReferees, refereeConflicts, type GameDoc, type RefereeDoc, type TeamDoc } from "@tt/shared";
import { clubByName, useMasterData } from "../../data/masterData.ts";
import type { TournamentDb } from "../../data/tournamentDb.ts";
import { sideName } from "../../finalText.ts";
import { formatTime } from "../../format.ts";
import { t } from "../../i18n.ts";
import { SaveNotice, useNotice } from "../SaveNotice.tsx";

export const refereeName = (r: Pick<RefereeDoc, "firstName" | "lastName">) => [r.firstName, r.lastName].filter(Boolean).join(" ");

/** Module "referees": who is there, and who referees which game. */
export function RefereesSection(props: {
  tournamentId: string;
  db: TournamentDb;
  referees: RefereeDoc[];
  teams: TeamDoc[];
  games: GameDoc[];
  /** Games that keep their referee. */
  begun: ReadonlySet<string>;
  canEdit: boolean;
}) {
  const { db, referees, teams, games, canEdit } = props;
  const { master } = useMasterData(canEdit);
  const { message, announce } = useNotice();
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState("");
  const addFirst = useRef<HTMLInputElement>(null);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      return true;
    } catch {
      setError(t.errors.generic);
      return false;
    }
  }

  /** The club as reference and name, from the master data or as typed. */
  const clubOf = (name: string): Pick<RefereeDoc, "clubId" | "clubName"> => {
    const club = clubByName(master, name);
    return { clubName: name.trim() || undefined, clubId: club?.id ?? teams.find((x) => x.clubId && x.clubName === name.trim())?.clubId };
  };

  async function add(fields: Omit<RefereeDoc, "_id" | "docType" | "tournamentId">) {
    if (referees.some((r) => refereeName(r).toLowerCase() === refereeName(fields).toLowerCase())) {
      setError(t.teams.duplicate(refereeName(fields)));
      return false;
    }
    return run(async () => {
      await db.save<RefereeDoc>({ _id: `referee:${newId()}`, docType: "referee", tournamentId: props.tournamentId, ...fields });
      announce(t.referees.added(refereeName(fields)));
    });
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries(new FormData(form)) as Record<string, string>;
    if (!f.lastName!.trim()) return;
    if (await add({ firstName: f.firstName!.trim() || undefined, lastName: f.lastName!.trim(), licence: f.licence === "on", ...clubOf(f.clubName!) })) {
      form.reset();
      addFirst.current?.focus();
    }
  }

  const known = master.masterReferee.filter((m) => !referees.some((r) => refereeName(r).toLowerCase() === refereeName(m).toLowerCase()));
  async function takePicked() {
    const m = known.find((x) => x.id === picked);
    if (m && (await add({ firstName: m.firstName, lastName: m.lastName, licence: m.licence, clubId: m.clubId, clubName: master.club.find((c) => c.id === m.clubId)?.name }))) setPicked("");
    document.getElementById("known-referee")?.focus();
  }

  const change = (r: RefereeDoc, fields: Partial<RefereeDoc>) =>
    run(async () => {
      await db.save<RefereeDoc>({ ...r, ...fields });
      announce(t.teams.saved(refereeName({ ...r, ...fields })));
    });

  function changeText(r: RefereeDoc, key: "firstName" | "lastName" | "clubName", input: HTMLInputElement) {
    const value = input.value.trim();
    if ((r[key] ?? "") === value) return;
    if (key === "lastName" && !value) {
      input.value = r.lastName;
      return setError(t.referees.nameMissing);
    }
    void change(r, key === "clubName" ? clubOf(value) : { [key]: value || undefined });
  }

  /** At most one person runs the tournament. */
  async function setLead(r: RefereeDoc, lead: boolean) {
    await run(async () => {
      for (const x of referees) if (x.lead && x._id !== r._id) await db.save<RefereeDoc>({ ...x, lead: false, leadOnly: false });
    });
    await change(r, { lead, ...(lead ? {} : { leadOnly: false }) });
  }

  async function remove(r: RefereeDoc) {
    const own = games.filter((g) => g.refereeId === r._id);
    if (!window.confirm(t.referees.removeConfirm(refereeName(r), own.length))) return;
    await run(async () => {
      for (const { refereeId: _gone, ...g } of own) await db.save<GameDoc>(g);
      await db.save({ ...r, _deleted: true });
      announce(t.teams.removed(refereeName(r)));
      addFirst.current?.focus();
    });
  }

  const numbers = gameNumbers(games);
  const sorted = [...games].sort((a, b) => numbers.get(a._id)! - numbers.get(b._id)!);
  const teamName = (id: string) => teams.find((x) => x._id === id)?.name ?? "?";

  async function assign(g: GameDoc, refereeId: string | undefined) {
    const { refereeId: _old, ...rest } = g;
    await db.save<GameDoc>({ ...rest, ...(refereeId ? { refereeId } : {}) });
  }

  /** Games already played or going on keep their referee. */
  async function propose() {
    const open = sorted.filter((g) => !props.begun.has(g._id));
    if (open.some((g) => g.refereeId) && !window.confirm(t.referees.proposeAgain)) return;
    const plan = proposeReferees(open, sorted.filter((g) => props.begun.has(g._id)), referees, teams);
    await run(async () => {
      for (const g of open) if (g.refereeId !== plan.get(g._id)) await assign(g, plan.get(g._id));
      const gaps = [...plan.values()].filter((x) => !x).length;
      announce(gaps ? t.referees.proposedWithGaps(gaps) : t.referees.proposed);
    });
  }

  const text = (r: RefereeDoc, key: "firstName" | "lastName" | "clubName", label: string) => (
    <div className="field">
      <label htmlFor={`${r._id}-${key}`}>{label}</label>
      <input
        id={`${r._id}-${key}`}
        required={key === "lastName"}
        list={key === "clubName" ? "referee-clubs" : undefined}
        maxLength={120}
        defaultValue={r[key]}
        key={r[key] ?? ""}
        onBlur={(e) => changeText(r, key, e.currentTarget)}
      />
    </div>
  );
  const clubs = [...new Set([...master.club.map((c) => c.name), ...teams.flatMap((x) => (x.clubName ? [x.clubName] : []))])].sort();

  return (
    <>
      <datalist id="referee-clubs">
        {clubs.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      {error && <p role="alert" className="error">{error}</p>}
      <SaveNotice message={message} />
      {referees.length === 0 && <p>{t.referees.none}</p>}
      <ul className="team-list plain">
        {referees.map((r) => (
          <li key={r._id}>
            <fieldset disabled={!canEdit} className="plain-fieldset">
              <legend className="visually-hidden">{refereeName(r)}</legend>
              <div className="inline-form">
                {text(r, "firstName", t.master.firstName)}
                {text(r, "lastName", t.master.lastName)}
                {text(r, "clubName", t.teams.club)}
                <label className="check">
                  <input type="checkbox" checked={r.licence === true} onChange={(e) => void change(r, { licence: e.currentTarget.checked })} /> {t.master.licence}
                </label>
                <label className="check">
                  <input type="checkbox" checked={r.lead === true} onChange={(e) => void setLead(r, e.currentTarget.checked)} /> {t.referees.lead}
                </label>
                {r.lead && (
                  <label className="check">
                    <input type="checkbox" checked={r.leadOnly === true} onChange={(e) => void change(r, { leadOnly: e.currentTarget.checked })} /> {t.referees.leadOnly}
                  </label>
                )}
                {canEdit && (
                  <button type="button" className="button-delete" aria-label={t.teams.remove(refereeName(r))} onClick={() => void remove(r)}>
                    ✕
                  </button>
                )}
              </div>
            </fieldset>
          </li>
        ))}
      </ul>
      {canEdit && (
        <section className="panel" aria-labelledby="add-referee">
          <h3 id="add-referee">{t.master.newReferee}</h3>
          {known.length > 0 && (
            <div className="inline-form">
              <div className="field">
                <label htmlFor="known-referee">{t.teams.fromMaster}</label>
                <select id="known-referee" value={picked} onChange={(e) => setPicked(e.currentTarget.value)}>
                  <option value="">{t.teams.choose}</option>
                  {known.map((m) => (
                    <option key={m.id} value={m.id}>
                      {refereeName(m)}
                    </option>
                  ))}
                </select>
              </div>
              <button type="button" className="button-secondary" onClick={() => void takePicked()}>
                {t.teams.take}
              </button>
            </div>
          )}
          <form onSubmit={submit} className="inline-form">
            <div className="field">
              <label htmlFor="ref-first">{t.master.firstName}</label>
              <input id="ref-first" name="firstName" maxLength={120} ref={addFirst} />
            </div>
            <div className="field">
              <label htmlFor="ref-last">{t.master.lastName}</label>
              <input id="ref-last" name="lastName" required maxLength={120} data-unsaved={t.teams.notAdded} />
            </div>
            <div className="field">
              <label htmlFor="ref-club">{t.teams.club}</label>
              <input id="ref-club" name="clubName" list="referee-clubs" maxLength={120} />
            </div>
            <label className="check">
              <input type="checkbox" name="licence" /> {t.master.licence}
            </label>
            <button type="submit">{t.master.add}</button>
          </form>
        </section>
      )}
      <h3>{t.referees.assignment}</h3>
      {sorted.length === 0 ? (
        <p>{t.referees.noPlan}</p>
      ) : (
        <>
          {canEdit && referees.length > 0 && (
            <button type="button" onClick={() => void propose()}>
              {t.referees.propose}
            </button>
          )}
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">{t.schedule.no}</th>
                  <th scope="col">{t.schedule.time}</th>
                  <th scope="col">{t.referees.game}</th>
                  <th scope="col">{t.referees.one}</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((g) => {
                  const r = referees.find((x) => x._id === g.refereeId);
                  const label = t.referees.gameOf(sideName(g, "A", games, teamName), sideName(g, "B", games, teamName));
                  const conflicts = r ? refereeConflicts(g, r, games, teams) : [];
                  return (
                    <tr key={g._id}>
                      <td>{numbers.get(g._id)}</td>
                      <td>{formatTime(g.start)}</td>
                      <td>{label}</td>
                      <td>
                        {canEdit ? (
                          <select
                            aria-label={t.referees.forGame(label)}
                            aria-describedby={conflicts.length ? `conflict-${g._id}` : undefined}
                            value={g.refereeId ?? ""}
                            onChange={(e) => {
                              const id = e.currentTarget.value;
                              void run(async () => {
                                await assign(g, id || undefined);
                                announce(t.referees.assigned(numbers.get(g._id)!));
                              });
                            }}
                          >
                            <option value="">{t.referees.open}</option>
                            {referees
                              .filter((x) => !x.leadOnly || x._id === g.refereeId)
                              .map((x) => (
                                <option key={x._id} value={x._id}>
                                  {refereeName(x)}
                                </option>
                              ))}
                          </select>
                        ) : (
                          r && refereeName(r)
                        )}
                        {conflicts.length > 0 && (
                          <span className="note" id={`conflict-${g._id}`}>
                            ⚠ {conflicts.map((c) => t.referees.conflict[c]).join(" ")}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
