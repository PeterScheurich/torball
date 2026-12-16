import { useEffect, useState } from "react";
import { buildFinals, DEFAULT_MODE, FINAL_SIZES, GROUPS, ids, MODE_PRESETS, modeHints, newId, sameMode, teamsByGroup, type FinalDef, type Group, type ModeHint, type ModePreset, type ModeSettings, type PresetId, type Rules, type SettingDoc, type Source, type TeamDoc } from "@tt/shared";
import { api } from "../../api.ts";
import { useAuth } from "../../auth.tsx";
import type { TournamentData } from "../../data/useTournament.ts";
import type { TournamentDb } from "../../data/tournamentDb.ts";
import { finalName, sourceText } from "../../finalText.ts";
import { t } from "../../i18n.ts";
import { SaveNotice, useNotice } from "../SaveNotice.tsx";

interface Template {
  id: string;
  name: string;
  value: ModeSettings;
}

/** Who plays whom: how often each pair meets, the groups, and which games follow them. */
export function ModeSection({ tournamentId, db, data, canEdit }: { tournamentId: string; db: TournamentDb; data: TournamentData; canEdit: boolean }) {
  const { message, announce } = useNotice();
  const [error, setError] = useState<string | null>(null);
  // The editor for own pairings is open. Until then they are just listed.
  const [editing, setEditing] = useState(false);
  const { teams } = data;
  const mode = data.mode ?? DEFAULT_MODE;
  const tables = teamsByGroup(teams, mode.groups);
  const sizes = tables.map((x) => x.teams.length);
  const finals = buildFinals(mode, sizes);
  const team = (id: string) => teams.find((x) => x._id === id)?.name ?? "?";
  const groups = GROUPS.slice(0, mode.groups);
  // Games have been played in these groups; the final round stays open until its own first game.
  const started = data.begun.size > 0;
  const finalsStarted = data.games.some((g) => g.final && data.begun.has(g._id));

  async function run(action: () => Promise<unknown>, text: string) {
    setError(null);
    try {
      await action();
      announce(text);
    } catch {
      setError(t.errors.generic);
    }
  }

  const write = (value: ModeSettings) =>
    db.save<SettingDoc<ModeSettings>>({ ...(data.modeDoc ?? { _id: ids.mode, docType: "setting", tournamentId }), value } as SettingDoc<ModeSettings>);
  /** Stored with the rules: the standard rules of the installation fill it in for a new tournament. */
  const saveMeetings = (value: Rules["mode"]) =>
    run(() => db.save<SettingDoc<Partial<Rules>>>({ ...(data.rulesDoc ?? { _id: ids.rules, docType: "setting", tournamentId }), value: { ...data.rulesDoc?.value, mode: value } }), t.finals.saved);
  const save = (change: Partial<ModeSettings>) => run(() => write({ ...mode, ...change }), t.finals.saved);

  /** Asks before pairings are lost that somebody made by hand. */
  const mayDrop = () => !mode.games || MODE_PRESETS.some((x) => sameMode(x.value, mode)) || window.confirm(t.finals.confirmBuilt);

  function take(value: ModeSettings, name: string) {
    if (!mayDrop()) return;
    setEditing(false);
    // Who plays on which field is a matter of this tournament.
    const { groupFields, finalField } = mode;
    void run(() => write({ ...value, ...(groupFields ? { groupFields } : {}), ...(finalField !== undefined ? { finalField } : {}) }), t.finals.taken(name));
  }

  function setGroups(n: ModeSettings["groups"]) {
    // Places in a group that is gone would never be filled.
    if (!mayDrop()) return;
    const { games: _own, ...rest } = mode;
    void run(() => write({ ...rest, groups: n }), t.finals.saved);
  }

  const setGroup = (x: TeamDoc, group: string) => {
    const { group: _old, ...rest } = x;
    return db.save<TeamDoc>({ ...rest, ...(group ? { group: group as Group } : {}) });
  };

  /** Deals the teams out at random, evenly. */
  function draw() {
    if (teams.some((x) => x.group) && !window.confirm(t.finals.confirmDraw)) return;
    const shuffled = [...teams].map((x) => ({ x, r: Math.random() })).sort((a, b) => a.r - b.r);
    void run(async () => {
      for (const [i, { x }] of shuffled.entries()) await setGroup(x, groups[i % groups.length]!);
    }, t.finals.drawnDone);
  }

  const hint = (h: ModeHint): string => {
    switch (h.id) {
      case "noGroup":
        return t.finals.hints.noGroup(h.teams.join(", "));
      case "smallGroup":
        return t.finals.hints.smallGroup(h.group, h.count);
      case "tooFew":
        return t.finals.hints.tooFew(h.finals);
      case "noOpponent":
        return t.finals.hints.noOpponent(sourceText({ place: h.place, group: h.group }, [], team));
      case "noPlace":
        return t.finals.hints.noPlace(sourceText({ place: h.place, group: h.group }, [], team));
      case "broken":
        return t.finals.hints.broken(finalName(finals.find((f) => f.key === h.key)!));
      default:
        return t.finals.hints[h.id];
    }
  };
  const hints = modeHints(mode, teams);

  /** `on` false: it keeps its place but has no meaning at the moment. */
  const check = (key: "third" | "placement", label: string, on: boolean) => (
    <div className="check">
      <input type="checkbox" id={`mode-${key}`} checked={mode[key]} disabled={finalsStarted || !on} onChange={(e) => void save({ [key]: e.currentTarget.checked })} />
      <label htmlFor={`mode-${key}`}>{label}</label>
    </div>
  );

  return (
    <>
      {error && <p role="alert" className="error">{error}</p>}
      <SaveNotice message={message} />
      <fieldset disabled={!canEdit} className="plain-fieldset">
        {started && canEdit && <p className="hint-box">{finalsStarted ? t.finals.lockedAll : t.finals.locked}</p>}
        {canEdit && <Templates mode={mode} locked={started} onTake={take} announce={announce} setError={setError} />}
        <div className="inline-form">
          <div className="field">
            <label htmlFor="mode-meetings">{t.rules.mode}</label>
            <select id="mode-meetings" value={data.rules.mode} disabled={started} onChange={(e) => void saveMeetings(e.currentTarget.value as Rules["mode"])}>
              <option value="single">{t.rules.modeSingle}</option>
              <option value="double">{t.rules.modeDouble}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="mode-groups">{t.finals.groups}</label>
            <select id="mode-groups" value={mode.groups} disabled={started} onChange={(e) => setGroups(Number(e.currentTarget.value) as ModeSettings["groups"])}>
              {([1, 2, 3, 4] as const).map((n) => (
                <option key={n} value={n}>{n === 1 ? t.finals.oneTable : n}</option>
              ))}
            </select>
          </div>
        </div>

        {mode.groups > 1 && (
          <>
            <h3>{t.finals.who}</h3>
            {teams.length === 0 ? (
              <p>{t.tournament.noTeams}</p>
            ) : (
              <>
                <table className="form-table group-table">
                  <tbody>
                    {teams.map((x) => (
                      <tr key={x._id}>
                        <th scope="row">
                          <label htmlFor={`group-${x._id}`}>{x.name}</label>
                        </th>
                        <td>
                          <select id={`group-${x._id}`} value={groups.includes(x.group as Group) ? x.group : ""} disabled={started && !!x.group} onChange={(e) => {
                            const group = e.currentTarget.value;
                            void run(() => setGroup(x, group), group ? t.finals.nowIn(x.name, group) : t.finals.nowOut(x.name));
                          }}>
                            <option value="">{t.finals.noGroup}</option>
                            {groups.map((g) => (
                              <option key={g} value={g}>{t.finals.group(g)}</option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {canEdit && !started && (
                  <p>
                    <button type="button" className="button-secondary" onClick={draw}>{t.finals.draw}</button>
                  </p>
                )}
              </>
            )}
          </>
        )}

        {mode.groups > 1 && data.rules.fields > 1 && (
          <>
            <h3>{t.finals.where}</h3>
            <p id="where-hint">{t.finals.whereHint}</p>
            <table className="form-table group-table">
              <tbody>
                {groups.map((g) => (
                  <tr key={g}>
                    <th scope="row">
                      <label htmlFor={`field-${g}`}>{t.finals.group(g)}</label>
                    </th>
                    <td>
                      <select id={`field-${g}`} aria-describedby="where-hint" value={(mode.groupFields?.[g] ?? 0) <= data.rules.fields ? (mode.groupFields?.[g] ?? 0) : 0} disabled={started} onChange={(e) => {
                        const { [g]: _old, ...others } = mode.groupFields ?? {};
                        const field = Number(e.currentTarget.value);
                        void save({ groupFields: { ...others, ...(field ? { [g]: field } : {}) } });
                      }}>
                        <option value={0}>{t.finals.anyField}</option>
                        {Array.from({ length: data.rules.fields }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>{t.finals.onField(n)}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        {hints.length > 0 && (
          <ul className="hint-box list">
            {hints.map((h, i) => (
              <li key={i}>{hint(h)}</li>
            ))}
          </ul>
        )}

        <h3>{t.finals.after}</h3>
        {!mode.games && mode.groups <= 2 && (
          <>
            <div className="field">
              <label htmlFor="mode-finals">{t.finals.size}</label>
              <select id="mode-finals" value={mode.finals} disabled={finalsStarted} onChange={(e) => {
                const n = Number(e.currentTarget.value) as ModeSettings["finals"];
                // The game for place 3 is the usual thing as soon as there are semifinals.
                void save({ finals: n, ...(n >= 4 && mode.finals < 4 ? { third: true } : {}) });
              }}>
                {FINAL_SIZES.map((n) => (
                  <option key={n} value={n}>{t.finals.sizes[n]}</option>
                ))}
              </select>
            </div>
            {check("third", t.finals.third, mode.finals >= 4)}
            {check("placement", t.finals.placement, mode.groups > 1 || mode.finals > 0)}
          </>
        )}
        {data.rules.fields > 1 && finals.some((f) => f.decides === 1) && (
          <div className="field">
            <label htmlFor="final-field">{t.finals.closing}</label>
            <select id="final-field" value={Math.min(mode.finalField ?? 1, data.rules.fields)} disabled={finalsStarted} onChange={(e) => void save({ finalField: Number(e.currentTarget.value) })}>
              {Array.from({ length: data.rules.fields }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>{t.finals.closingOn(n)}</option>
              ))}
              <option value={0}>{t.finals.closingTogether}</option>
            </select>
          </div>
        )}
        {mode.games && editing ? (
          <fieldset disabled={finalsStarted} className="plain-fieldset">
          <OwnGames games={mode.games} groups={groups} most={Math.max(2, ...sizes)} teams={teams} save={(games, text) => void run(() => write({ ...mode, games }), text)} />
          </fieldset>
        ) : finals.length === 0 ? (
          <p>{t.finals.none}</p>
        ) : (
          <ul className="list">
            {finals.map((f) => (
              <li key={f.key}>
                <strong>{finalName(f)}:</strong> {sourceText(f.a, finals, team)} – {sourceText(f.b, finals, team)}
              </li>
            ))}
          </ul>
        )}
        {canEdit && !finalsStarted && (
          <p>
            {!(mode.games && editing) && (
              <button type="button" className="button-secondary" onClick={() => {
                setEditing(true);
                if (!mode.games) void save({ games: finals });
              }}>
                {t.finals.editOwn}
              </button>
            )}{" "}
            {mode.games && mode.groups <= 2 && (
              <button type="button" className="button-secondary" onClick={() => {
                if (!mayDrop()) return;
                setEditing(false);
                const { games: _own, ...rest } = mode;
                void run(() => write(rest), t.finals.saved);
              }}>
                {t.finals.useBuilt}
              </button>
            )}
          </p>
        )}
      </fieldset>
    </>
  );
}

const asText = (s: Source) => JSON.stringify(s);

/** Own pairings: every game has a name and two sides, each picked from a list. */
function OwnGames({ games, groups, most, teams, save }: { games: FinalDef[]; groups: readonly Group[]; most: number; teams: TeamDoc[]; save: (games: FinalDef[], text: string) => void }) {
  const team = (id: string) => teams.find((x) => x._id === id)?.name ?? "?";
  const change = (key: string, fields: Partial<FinalDef>) => save(games.map((g) => (g.key === key ? { ...g, ...fields } : g)), t.finals.saved);
  const places: Source[] =
    groups.length > 1 ? groups.flatMap((group) => Array.from({ length: most }, (_, i) => ({ place: i + 1, group }))) : Array.from({ length: most }, (_, i) => ({ place: i + 1 }));

  const side = (g: FinalDef, s: "a" | "b") => {
    const others = games.filter((x) => x.key !== g.key);
    const blocks: [string, Source[]][] = [
      [t.finals.fromTable, places],
      [t.finals.fromGame, others.flatMap((x) => [{ winner: x.key }, { loser: x.key }])],
      [t.finals.fixed, teams.map((x) => ({ team: x._id }))],
    ];
    const known = blocks.some(([, list]) => list.some((x) => asText(x) === asText(g[s])));
    return (
      <div className="field">
        <label htmlFor={`${g.key}-${s}`}>{s === "a" ? t.print.teamA : t.print.teamB}</label>
        <select id={`${g.key}-${s}`} value={asText(g[s])} onChange={(e) => change(g.key, { [s]: JSON.parse(e.currentTarget.value) as Source })}>
          {!known && <option value={asText(g[s])}>{sourceText(g[s], games, team)}</option>}
          {blocks.map(([label, list]) => list.length > 0 && (
            <optgroup key={label} label={label}>
              {list.map((x) => (
                <option key={asText(x)} value={asText(x)}>{sourceText(x, games, team)}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
    );
  };

  return (
    <>
      <p>{t.finals.ownHint}</p>
      <ol className="team-list">
        {games.map((g) => (
          <li key={g.key}>
            <fieldset className="plain-fieldset">
              <legend className="visually-hidden">{finalName(g)}</legend>
              <div className="inline-form">
                <div className="field">
                  <label htmlFor={`${g.key}-name`}>{t.finals.gameName}</label>
                  <input id={`${g.key}-name`} maxLength={80} defaultValue={finalName(g)} key={finalName(g)} onBlur={(e) => {
                    const name = e.currentTarget.value.trim();
                    if (name === finalName(g)) return;
                    const { name: _old, ...rest } = g;
                    save(games.map((x) => (x.key === g.key ? { ...rest, ...(name ? { name } : {}) } : x)), t.finals.saved);
                  }} />
                </div>
                {side(g, "a")}
                {side(g, "b")}
                <div className="field">
                  <label htmlFor={`${g.key}-decides`}>{t.finals.decides}</label>
                  <select id={`${g.key}-decides`} value={g.decides ?? ""} onChange={(e) => change(g.key, { decides: Number(e.currentTarget.value) || undefined })}>
                    <option value="">{t.finals.decidesNothing}</option>
                    {Array.from({ length: Math.max(teams.length - 1, 1) }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>{t.finals.decidesPlaces(n)}</option>
                    ))}
                  </select>
                </div>
                <button type="button" className="button-delete" aria-label={t.teams.remove(finalName(g))} onClick={() => {
                  document.getElementById("add-final")?.focus();
                  save(games.filter((x) => x.key !== g.key), t.teams.removed(finalName(g)));
                }}>
                  ✕
                </button>
              </div>
            </fieldset>
          </li>
        ))}
      </ol>
      <p>
        <button type="button" id="add-final" onClick={() => {
          const key = `X${newId()}`;
          save([...games, { key, name: t.finals.newGame(games.length + 1), a: places[0]!, b: places[1]! }], t.finals.added);
          window.setTimeout(() => document.getElementById(`${key}-name`)?.focus(), 300);
        }}>
          {t.finals.add}
        </button>
      </p>
    </>
  );
}

/** Ready modes: the ones of the program and own ones for every tournament. Everybody uses them, admins and managers keep them. */
function Templates({ mode, locked, onTake, announce, setError }: { mode: ModeSettings; locked: boolean; onTake: (value: ModeSettings, name: string) => void; announce: (text: string) => void; setError: (text: string | null) => void }) {
  const { me } = useAuth();
  const mayKeep = !!me && !me.helper && me.globalRole !== "user";
  const [list, setList] = useState<Template[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const load = () => api<Template[]>("GET", "/modes").then(setList, () => {});
  useEffect(() => void load(), []);
  const presets = (MODE_PRESETS as readonly ModePreset[]).map((x) => ({ ...x, ...t.finals.presets[x.id as PresetId] }));
  const current = [...presets, ...list].find((x) => sameMode(x.value, mode))?.id ?? "";
  // Shows what the tournament uses until something else is picked.
  const shown = picked ?? current;
  const own = list.find((x) => x.id === shown);
  const preset = presets.find((x) => x.id === shown);
  const chosen = own ?? preset;

  async function call(action: () => Promise<unknown>, text: string) {
    setError(null);
    try {
      await action();
      await load();
      announce(text);
      return true;
    } catch {
      setError(t.errors.generic);
      return false;
    }
  }

  return (
    <>
        <div className="inline-form">
          <div className="field">
            <label htmlFor="template">{t.finals.ready}</label>
            <select id="template" value={shown} disabled={locked} aria-describedby="template-hint" onChange={(e) => setPicked(e.currentTarget.value)}>
              {!current && <option value="">{t.finals.ownMix}</option>}
              {[{ label: t.finals.builtIn, modes: presets }, { label: t.finals.ownTemplates, modes: list }].map((g) => g.modes.length > 0 && (
                <optgroup key={g.label} label={g.label}>
                  {g.modes.map((x) => (
                    <option key={x.id} value={x.id}>{x.name}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <button type="button" className="button-secondary" disabled={locked} onClick={() => {
            if (!chosen) return document.getElementById("template")?.focus();
            onTake(chosen.value, chosen.name);
            setPicked(null);
          }}>
            {t.teams.take}
          </button>
          {mayKeep && own && (
            <button type="button" className="button-delete" aria-label={t.teams.remove(own.name)} onClick={() => {
              if (!window.confirm(t.finals.confirmTemplate(own.name))) return;
              document.getElementById("template")?.focus();
              void call(() => api("DELETE", `/modes/${own.id}`), t.teams.removed(own.name)).then((ok) => ok && setPicked(null));
            }}>
              ✕
            </button>
          )}
        </div>
        <p id="template-hint" className="template-hint">
          {preset && `${preset.hint} ${preset.exactly ? t.finals.forExactly(preset.teams) : t.finals.forAtLeast(preset.teams)}`}
        </p>
      {mayKeep && (
        <details>
        <summary>{t.finals.templates}</summary>
        <form className="inline-form" onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const name = String(new FormData(form).get("name")).trim();
          if (!name || (list.some((x) => x.name === name) && !window.confirm(t.finals.replaceTemplate(name)))) return;
          void call(() => api("POST", "/modes", { name, value: mode }), t.finals.kept(name)).then((ok) => ok && form.reset());
        }}>
          <div className="field">
            <label htmlFor="template-name">{t.finals.templateName}</label>
            <input id="template-name" name="name" required maxLength={80} aria-describedby={mode.games?.some((g) => "team" in g.a || "team" in g.b) ? "template-fixed" : undefined} />
          </div>
          <button type="submit" className="button-secondary" disabled={mode.games?.some((g) => "team" in g.a || "team" in g.b)}>{t.finals.keep}</button>
        </form>
      {mode.games?.some((g) => "team" in g.a || "team" in g.b) && <p id="template-fixed">{t.finals.templateFixed}</p>}
        </details>
      )}
    </>
  );
}
