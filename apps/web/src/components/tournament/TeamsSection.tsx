import { useRef, useState, type FormEvent } from "react";
import { newId, type EventDoc, type GameDoc, type PlayerDoc, type Rules, type TeamDoc } from "@tt/shared";
import { clubByName, useMasterData } from "../../data/masterData.ts";
import type { TournamentDb } from "../../data/tournamentDb.ts";
import { t } from "../../i18n.ts";
import { PlaceSuggestions } from "../PlaceSuggestions.tsx";
import { SaveNotice, useNotice } from "../SaveNotice.tsx";
import { Squad } from "./Squad.tsx";

/** The teams; `squads` adds each team's players (left out while setting up a tournament). */
export function TeamsSection(props: {
  tournamentId: string;
  db: TournamentDb;
  teams: TeamDoc[];
  players: PlayerDoc[];
  games: GameDoc[];
  begun: ReadonlySet<string>;
  events: EventDoc[];
  canEdit: boolean;
  rules: Rules;
  squads: boolean;
}) {
  const { tournamentId, db, canEdit, games } = props;
  const { message, announce } = useNotice();
  const [error, setError] = useState<string | null>(null);
  const { master } = useMasterData(canEdit);
  const { international } = props.rules;
  const showState = international || props.rules.stateDerbies;
  const addName = useRef<HTMLInputElement>(null);

  // Keep the order while this list is open: sorting again after a rename would move the row away
  // from under the keyboard focus.
  const order = useRef<string[]>([]);
  for (const x of props.teams) if (!order.current.includes(x._id)) order.current.push(x._id);
  const teams = [...props.teams].sort((a, b) => order.current.indexOf(a._id) - order.current.indexOf(b._id));

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries(new FormData(form)) as { name: string; clubName: string };
    if (await addTeam(f.name.trim(), f.clubName.trim())) {
      form.reset();
      addName.current?.focus();
    }
  }

  async function addTeam(name: string, clubName: string) {
    if (!name) return false;
    const club = clubByName(master, clubName);
    const state = club && (international ? club.country : club.state);
    if (teams.some((x) => x.name.toLowerCase() === name.toLowerCase())) {
      setError(t.teams.duplicate(name));
      return false;
    }
    setError(null);
    try {
      await db.save<TeamDoc>({
        _id: `team:${newId()}`,
        docType: "team",
        tournamentId,
        name,
        ...(clubName ? { clubName: club?.name ?? clubName } : {}),
        ...(club ? { clubId: club.id } : {}),
        ...(state ? { state } : {}),
        pos: Math.max(0, ...teams.map((x) => x.pos ?? 0)) + 1,
      });
      announce(t.tournament.teamAdded(name));
      return true;
    } catch {
      setError(t.errors.generic);
      return false;
    }
  }

  async function change(team: TeamDoc, key: "name" | "clubName" | "state", input: HTMLInputElement) {
    const value = input.value.trim();
    if ((team[key] ?? "") === value) return;
    if (key === "name" && (!value || teams.some((x) => x._id !== team._id && x.name.toLowerCase() === value.toLowerCase()))) {
      input.value = team.name;
      return setError(value ? t.teams.duplicate(value) : t.teams.nameMissing(team.name));
    }
    setError(null);
    const { [key]: _old, ...rest } = team;
    if (key === "clubName") {
      // The reference follows the name: another club must not count as the old one.
      delete rest.clubId;
      const club = clubByName(master, value);
      if (club) rest.clubId = club.id;
    }
    try {
      await db.save<TeamDoc>({ ...rest, ...(value ? { [key]: value } : {}) } as TeamDoc);
      announce(t.teams.saved(key === "name" ? value : team.name));
    } catch {
      setError(t.errors.generic);
    }
  }

  const gamesOf = (team: TeamDoc) => games.filter((g) => g.teamA === team._id || g.teamB === team._id);
  const hasBegun = (team: TeamDoc) => gamesOf(team).some((g) => props.begun.has(g._id));

  async function remove(team: TeamDoc) {
    // Final games stay: their teams follow from the standings.
    const own = gamesOf(team).filter((g) => !g.final);
    if (hasBegun(team)) return setError(t.teams.hasResults(team.name));
    if (!window.confirm(own.length ? t.teams.confirmRemoveWithPlan(team.name) : t.teams.confirmRemove(team.name))) return;
    setError(null);
    try {
      // Only this team's games go; the schedule then says that it no longer fits the teams.
      for (const g of own) await db.save({ ...g, _deleted: true });
      for (const p of props.players.filter((x) => x.teamId === team._id)) await db.save({ ...p, _deleted: true });
      await db.save({ ...team, _deleted: true });
      addName.current?.focus();
      announce(t.teams.removed(team.name));
    } catch {
      setError(t.errors.generic);
    }
  }

  const [picked, setPicked] = useState("");
  const taken = new Set(teams.map((x) => x.name.toLowerCase()));
  const known = master.clubTeam
    .filter((x) => !taken.has(x.name.toLowerCase()))
    .map((x) => ({ id: x.id, name: x.name, club: master.club.find((c) => c.id === x.clubId)?.name ?? "" }));

  async function takePicked() {
    const x = known.find((k) => k.id === picked);
    if (!x) return document.getElementById("known-team")?.focus();
    if (await addTeam(x.name, x.club)) {
      setPicked("");
      document.getElementById("known-team")?.focus();
    }
  }

  return (
    <>
      <p>{teams.length === 0 ? t.tournament.noTeams : t.teams.count(teams.length)}</p>
      {error && <p role="alert" className="error">{error}</p>}
      <SaveNotice message={message} />
      {teams.length > 0 && (
        <ol className="team-list">
          {teams.map((x) => (
            <li key={x._id}>
              {canEdit ? (
                <div className="inline-form">
                  <div className="field">
                    <label htmlFor={`${x._id}-name`}>{t.teams.name}</label>
                    <input id={`${x._id}-name`} required maxLength={80} defaultValue={x.name} key={x.name} onBlur={(e) => void change(x, "name", e.currentTarget)} />
                  </div>
                  <div className="field">
                    <label htmlFor={`${x._id}-club`}>{t.teams.club}</label>
                    <input id={`${x._id}-club`} list="clubs" maxLength={120} defaultValue={x.clubName} key={`c-${x.clubName}`} onBlur={(e) => void change(x, "clubName", e.currentTarget)} />
                  </div>
                  {showState && (
                    <div className="field">
                      <label htmlFor={`${x._id}-state`}>{international ? t.teams.country : t.teams.state}</label>
                      <input id={`${x._id}-state`} list="places" maxLength={60} defaultValue={x.state} key={`s-${x.state}`} onBlur={(e) => void change(x, "state", e.currentTarget)} />
                    </div>
                  )}
                  <button type="button" className="button-delete" aria-label={t.teams.remove(x.name)} onClick={() => void remove(x)}>
                    ✕
                  </button>
                </div>
              ) : (
                <>
                  <strong>{x.name}</strong>
                  {x.clubName && <span> ({x.clubName})</span>}
                </>
              )}
              {props.squads && <Squad team={x} players={props.players.filter((p) => p.teamId === x._id)} rules={props.rules} events={props.events} begun={hasBegun(x)} db={db} canEdit={canEdit} />}
            </li>
          ))}
        </ol>
      )}
      {canEdit && (
        <section aria-labelledby="add-team-heading" className="panel">
          <h3 id="add-team-heading">{t.teams.addTitle}</h3>
          {showState && (
            <PlaceSuggestions
              id="places"
              kind={international ? "country" : "state"}
              used={master.club.map((c) => (international ? c.country : c.state))}
            />
          )}
          <datalist id="clubs">
            {master.club.map((c) => (
              <option key={c.id} value={c.name} />
            ))}
          </datalist>
          {known.length > 0 && (
            <div className="inline-form">
              <div className="field">
                <label htmlFor="known-team">{t.teams.fromMaster}</label>
                <select id="known-team" value={picked} onChange={(e) => setPicked(e.currentTarget.value)}>
                  <option value="">{t.teams.choose}</option>
                  {known.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name} ({x.club})
                    </option>
                  ))}
                </select>
              </div>
              <button type="button" className="button-secondary" onClick={() => void takePicked()}>
                {t.teams.take}
              </button>
            </div>
          )}
          <form onSubmit={add} className="inline-form">
            <div className="field">
              <label htmlFor="team-name">{t.tournament.teamName}</label>
              <input id="team-name" name="name" ref={addName} required maxLength={80} data-unsaved={t.teams.notAdded} />
            </div>
            <div className="field">
              <label htmlFor="team-club">{t.tournament.clubName}</label>
              <input id="team-club" name="clubName" list="clubs" maxLength={120} />
            </div>
            <button type="submit">{t.tournament.addTeam}</button>
          </form>
        </section>
      )}
    </>
  );
}
