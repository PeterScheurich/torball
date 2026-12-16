import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  buildFinals,
  changeField,
  closingMisplaced,
  fieldsOutdated,
  finalsOutdated,
  gameNumbers,
  groupPairings,
  ids,
  moveSlot,
  moveToNumber,
  parseScore,
  placeFinals,
  planSchedule,
  scheduleOutdated,
  scheduleWarnings,
  slotStart,
  swapGames,
  swapSides,
  teamsByGroup,
  type Delays,
  type FinalDef,
  type ModeSettings,
  type SettingDoc,
  type GameDoc,
  type GameResult,
  type ResultDoc,
  type Rules,
  type TeamDoc,
  newId,
} from "@tt/shared";
import type { TournamentDb } from "../../data/tournamentDb.ts";
import { finalName, sideName } from "../../finalText.ts";
import { formatTime } from "../../format.ts";
import { t } from "../../i18n.ts";
import { SaveNotice, useNotice } from "../SaveNotice.tsx";
import { useGameFilter, useRememberedParams } from "./GameFilter.tsx";
import { useRowDrag } from "./useRowDrag.ts";

type Place = Pick<GameDoc, "_id" | "slot" | "field" | "start" | "teamA" | "teamB" | "final">;
/** How things were before one change by hand. */
interface Snapshot {
  games: Place[];
  delays?: Delays;
}

/** "HH:MM" for a time field, whatever the language of the display. */
const localTime = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/**
 * The schedule. `planOnly` (while setting up) shows just the plan; otherwise each game has its
 * result between the two team names, the way a score is read, and the games can be filtered.
 */
export function ScheduleSection(props: {
  tournamentId: string;
  date?: string;
  db: TournamentDb;
  rules: Rules;
  teams: TeamDoc[];
  games: GameDoc[];
  results: Map<string, GameResult>;
  /** Games with a result or a protocol: they keep their place. */
  begun: ReadonlySet<string>;
  /** Games whose clock has been started: both teams are there. */
  running: ReadonlySet<string>;
  disputed: ReadonlyMap<string, ResultDoc[]>;
  /** Results entered by hand; the others come from a protocol and are not edited here. */
  entered: Map<string, ResultDoc>;
  canPlan: boolean;
  canEnterResults: boolean;
  canDeleteResults: boolean;
  planOnly?: boolean;
  delays: Delays;
  delaysDoc?: SettingDoc<Delays>;
  /** Module "digital protocol" is on. */
  protocol: boolean;
  /** Groups and the games after them. */
  mode?: ModeSettings;
  /** Played final games whose teams no longer fit the standings. */
  conflicts: ReadonlySet<string>;
  /** Module "referees": their names by id. */
  referees?: Map<string, string>;
}) {
  const { db, rules, teams, games, results, begun, entered, canPlan, delays } = props;
  const { message, announce } = useNotice();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [undo, setUndo] = useState<Snapshot[]>([]);
  const [absent, setAbsent] = useState<GameDoc | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const question = useRef<HTMLHeadingElement>(null);

  // Open only once the question is rendered, and put the focus on it: on a button, a second press
  // of Enter would already answer.
  useEffect(() => {
    if (!absent) return;
    dialog.current?.showModal();
    question.current?.focus();
  }, [absent]);

  const name = (id: string) => teams.find((x) => x._id === id)?.name ?? "?";
  const numbers = gameNumbers(games);
  const sorted = [...games].sort((a, b) => numbers.get(a._id)! - numbers.get(b._id)!);
  const warnings = scheduleWarnings(games);
  /** Who of this game also played in the slot right before. */
  const withoutBreak = (g: GameDoc) =>
    [g.teamA, g.teamB]
      .filter((id) => games.some((x) => x.slot === g.slot! - 1 && (x.teamA === id || x.teamB === id)))
      .map(name)
      .join(", ");
  const side = (g: GameDoc, s: "A" | "B") => sideName(g, s, games, name);
  const groups = props.mode?.groups ?? 1;
  const groupGames = games.filter((g) => !g.final);
  const [params, setParams] = useRememberedParams(props.tournamentId);
  const filter = useGameFilter({ games: sorted, teams, groups, results, params, setParams, keep: true });
  const [filterOpen] = useState(filter.active);
  /** The arrows swap with the neighbour somebody sees. */
  const shown = props.planOnly ? sorted : filter.shown;
  const wanted = groupPairings(teams, groups, rules.mode, rules.stateDerbies, props.mode?.groupFields);
  const finals = props.mode ? buildFinals(props.mode, teamsByGroup(teams, groups).map((x) => x.teams.length)) : [];
  const startOf = (g: GameDoc) => (g.slot === undefined ? g.start : slotStart(rules, props.date, g.slot, delays));
  const outdated = games.length > 0 && scheduleOutdated(groupGames, wanted);
  const finalsChanged = groupGames.length > 0 && (!outdated || begun.size > 0) && finalsOutdated(finals, games);
  const closingBegun = games.some((g) => (g.final?.decides === 1 || g.final?.decides === 3) && begun.has(g._id));
  const misplaced = !finalsChanged && !outdated && !closingBegun && closingMisplaced(games, rules.fields, props.mode?.finalField);
  // Once games have begun the plan cannot be made again, so there is nothing to say.
  const fieldsChanged = begun.size === 0 && !outdated && fieldsOutdated(groupGames, wanted, rules.fields);
  const timesChanged = games.some((g) => startOf(g) !== g.start);
  const fields = Math.max(rules.fields, ...games.map((g) => g.field ?? 1));
  const showField = rules.fields > 1 || games.some((g) => (g.field ?? 1) > 1);

  /** One change at a time; a second click meanwhile would plan twice. */
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch {
      setError(t.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  function generate() {
    if (wanted.length === 0) return setError(groups > 1 ? t.finals.needGroups : t.schedule.needTeams);
    if (begun.size > 0) return setError(t.schedule.hasResults);
    if (games.length > 0 && !window.confirm(t.schedule.confirmReplace)) return;
    void run(async () => {
      const plan = planSchedule(wanted, rules.fields);
      // Old games are deleted, not edited: a new plan is a new set of games.
      for (const g of games) await db.save({ ...g, _deleted: true });
      if (props.delaysDoc) await db.save({ ...props.delaysDoc, value: {} });
      setUndo([]);
      for (const p of plan) {
        const start = slotStart(rules, props.date, p.slot);
        await db.save<GameDoc>({
          _id: `game:${newId()}`,
          docType: "game",
          tournamentId: props.tournamentId,
          teamA: p.teamA,
          teamB: p.teamB,
          slot: p.slot,
          field: p.field,
          ...(start ? { start } : {}),
          ...(p.warning ? { warning: p.warning } : {}),
        });
      }
      const after = Math.max(...plan.map((p) => p.slot)) + 1;
      for (const p of placeFinals(finals, after, rules.fields, props.mode?.finalField)) await saveFinal(p, {});
      announce(t.schedule.generated(plan.length + finals.length, plan.filter((p) => p.warning).length));
    });
  }

  function saveFinal({ def, slot, field }: { def: FinalDef; slot: number; field: number }, delaysNow: Delays, old?: GameDoc) {
    const start = slotStart(rules, props.date, slot, delaysNow);
    const { start: _s, winner: _w, ...rest } = old ?? ({ _id: `game:${newId()}` } as GameDoc);
    return db.save<GameDoc>({ ...rest, docType: "game", tournamentId: props.tournamentId, teamA: "", teamB: "", final: def, slot, field, ...(start ? { start } : {}) });
  }

  /** Brings the final games in line with the mode; what has begun stays as it is. */
  function updateFinals() {
    void run(async () => {
      const old = new Map(games.flatMap((g) => (g.final ? [[g.final.key, g] as const] : [])));
      const after = Math.max(-1, ...groupGames.map((g) => g.slot ?? 0)) + 1;
      for (const p of placeFinals(finals, after, rules.fields, props.mode?.finalField)) {
        const g = old.get(p.def.key);
        old.delete(p.def.key);
        if (!g || !begun.has(g._id)) await saveFinal(p, delays, g);
      }
      for (const g of old.values()) if (!begun.has(g._id)) await db.save({ ...g, _deleted: true });
      setUndo([]);
      announce(t.finals.updated);
      document.getElementById("edit-plan")?.focus();
    });
  }

  function decide(g: GameDoc, winner: "A" | "B") {
    document.getElementById(`row-${g._id}`)?.focus();
    void run(async () => {
      await db.save<GameDoc>({ ...g, winner });
      announce(t.finals.decided(side(g, winner)));
    });
  }

  function updateTimes() {
    void run(async () => {
      for (const g of games) {
        const start = startOf(g);
        if (start === g.start) continue;
        const { start: _old, ...rest } = g;
        await db.save<GameDoc>({ ...rest, ...(start ? { start } : {}) });
      }
      announce(t.schedule.timesUpdated);
    });
  }

  /** Writes new places, times or sides and remembers the old ones for "undo". */
  async function change(changed: GameDoc[], nextDelays?: Delays) {
    const before: Snapshot = {
      games: changed.map((c) => games.find((g) => g._id === c._id)!).map(({ _id, slot, field, start, teamA, teamB, final }) => ({ _id, slot, field, start, teamA, teamB, final })),
      delays: nextDelays ? delays : undefined,
    };
    await writePlaces(changed, nextDelays);
    setUndo((u) => [...u.slice(-9), before]);
  }

  async function writePlaces(changed: Place[], nextDelays?: Delays) {
    if (nextDelays) {
      await db.save<SettingDoc<Delays>>({
        ...(props.delaysDoc ?? { _id: ids.schedule, docType: "setting", tournamentId: props.tournamentId, value: {} }),
        value: nextDelays,
      });
    }
    for (const { _id, slot, field, start, teamA, teamB, final } of changed) {
      // The current document: an earlier change has given it a new revision.
      const { start: _s, ...rest } = games.find((g) => g._id === _id)!;
      await db.save<GameDoc>({ ...rest, slot, field, teamA, teamB, ...(final ? { final } : {}), ...(start ? { start } : {}) });
    }
  }

  function move(g: GameDoc, by: -1 | 1) {
    const other = shown[shown.indexOf(g) + by];
    if (!other) return;
    const swapped = swapGames(games, g, other);
    if (!swapped) return setError(t.schedule.swapClash);
    void run(async () => {
      const [a, b] = swapped;
      await change([
        { ...a, start: other.start },
        { ...b, start: g.start },
      ]);
      announce(t.schedule.moved(side(g, "A"), side(g, "B"), numbers.get(other._id)!));
      // The row moved; the focus goes with it, to a button that still does something.
      window.setTimeout(() => {
        const up = document.getElementById(`up-${g._id}`) as HTMLButtonElement | null;
        const down = document.getElementById(`down-${g._id}`) as HTMLButtonElement | null;
        (by < 0 ? (up?.disabled ? down : up) : down?.disabled ? up : down)?.focus();
      }, 50);
    });
  }

  function changeNumber(g: GameDoc, input: HTMLInputElement) {
    const old = numbers.get(g._id)!;
    const number = Number(input.value);
    if (number !== old && !moveTo(g, number, document.activeElement === input)) input.value = String(old);
  }

  /** False if the game cannot have this number; the reason is then shown. */
  function moveTo(g: GameDoc, number: number, refocus = false): boolean {
    const refuse = (text: string) => {
      setError(text);
      return false;
    };
    const target = games.find((x) => numbers.get(x._id) === number);
    if (!target) return refuse(t.schedule.numberInvalid(games.length));
    if (fixed(target)) return refuse(t.schedule.numberTaken(number));
    const moved = moveToNumber(games, g, number, fixed);
    if (!moved) return refuse(t.schedule.swapClash);
    void run(async () => {
      // The times belong to the places, not to the games.
      await change(moved.map((x) => ({ ...x, start: games.find((o) => o.slot === x.slot && o.start)?.start })));
      announce(t.schedule.moved(side(g, "A"), side(g, "B"), number));
      if (refocus) window.setTimeout(() => document.getElementById(`no-${g._id}`)?.focus(), 50);
    });
    return true;
  }

  const drag = useRowDrag((from, at) => {
    // Dragged down, the game takes the place of the one it lands below.
    const target = shown[at > from ? at - 1 : at];
    if (shown[from] && target) moveTo(shown[from], numbers.get(target._id)!);
  });

  function changeTime(g: GameDoc, input: HTMLInputElement) {
    if (input.value === localTime(g.start) || g.slot === undefined) return;
    const nextDelays = moveSlot(rules, delays, g.slot, input.value);
    if (!nextDelays) {
      input.value = localTime(g.start);
      return setError(t.schedule.timeTooEarly);
    }
    void run(async () => {
      const changed = games.filter((x) => (x.slot ?? -1) >= g.slot!).map((x) => ({ ...x, start: slotStart(rules, props.date, x.slot!, nextDelays) }));
      await change(changed, nextDelays);
      announce(t.schedule.timeChanged(numbers.get(g._id)!, changed.length));
    });
  }

  function moveToField(g: GameDoc, field: number) {
    const [moved, other] = changeField(games, g, field);
    if (other && begun.has(other._id)) return setError(t.schedule.fieldTaken(field));
    void run(async () => {
      await change(other ? [moved!, other] : [moved!]);
      announce(t.schedule.fieldChanged(side(g, "A"), side(g, "B"), field) + (other ? ` ${t.schedule.fieldChanged(side(other, "A"), side(other, "B"), other.field!)}` : ""));
      // The games of one time are sorted by field: the row may have moved.
      window.setTimeout(() => document.getElementById(`field-${g._id}`)?.focus(), 50);
    });
  }

  function changeSides(g: GameDoc) {
    const swapped = swapSides(g);
    void run(async () => {
      await change([swapped]);
      announce(t.schedule.sidesSwapped(side(g, "B"), side(g, "A")));
      // The button was disabled while saving, which drops the focus.
      window.setTimeout(() => document.getElementById(`sides-${g._id}`)?.focus(), 50);
    });
  }

  function undoLast() {
    const last = undo[undo.length - 1];
    if (!last) return;
    void run(async () => {
      await writePlaces(last.games.filter((x) => games.some((g) => g._id === x._id)), last.delays);
      setUndo((u) => u.slice(0, -1));
      announce(t.schedule.undone);
      // With nothing left to undo the button is disabled and would drop the focus.
      if (undo.length === 1) document.getElementById("edit-plan")?.focus();
    });
  }

  const fixed = (g: GameDoc | undefined) => !g || begun.has(g._id);

  async function finish(list: ResultDoc[], text: string) {
    await run(async () => {
      for (const r of list) await db.save<ResultDoc>({ ...r, final: true });
      announce(text);
    });
  }
  const unfinished = [...entered.values()].filter((r) => !r.final && games.some((g) => g._id === r.gameId));

  /** Settles a game for which two devices entered different results. */
  function settle(g: GameDoc, take?: ResultDoc) {
    const doc = entered.get(g._id);
    if (!doc) return;
    document.getElementById(`row-${g._id}`)?.focus();
    void run(async () => {
      for (const o of props.disputed.get(g._id) ?? []) await db.save({ ...o, _deleted: true });
      const { noShow: _old, ...rest } = doc;
      const r = take ?? doc;
      if (take) await db.save<ResultDoc>({ ...rest, a: take.a, b: take.b, ...(take.noShow ? { noShow: take.noShow } : {}) });
      announce(t.schedule.resultSaved(name(g.teamA), name(g.teamB), r.a, r.b));
    });
  }

  async function saveResult(g: GameDoc, a: number, b: number, noShow?: "A" | "B") {
    const { noShow: _old, ...rest } = entered.get(g._id) ?? ({} as Partial<ResultDoc>);
    try {
      await db.save<ResultDoc>({
        ...rest,
        _id: `result:${g._id.replace(/^game:/, "")}`,
        docType: "result",
        tournamentId: props.tournamentId,
        gameId: g._id,
        a,
        b,
        ...(g.final ? { teams: [g.teamA, g.teamB] as [string, string] } : {}),
        ...(noShow ? { noShow } : {}),
      });
      setError(null);
      announce(t.schedule.resultSaved(name(g.teamA), name(g.teamB), a, b));
    } catch {
      setError(t.errors.generic);
    }
  }

  /**
   * Saves once the focus leaves the whole game, not between its two fields: correcting 3:1 to 2:2
   * would otherwise store 2:1 on the way.
   */
  function onLeaveScore(g: GameDoc, box: HTMLElement, next: EventTarget | null) {
    if (next instanceof Node && box.contains(next)) return;
    const [ia, ib] = [...box.querySelectorAll<HTMLInputElement>("input")];
    if (!ia || !ib) return;
    const old = entered.get(g._id);
    const label = `${name(g.teamA)} – ${name(g.teamB)}`;
    if (ia.validity.badInput || ib.validity.badInput) return setError(t.schedule.resultInvalid(label));
    if (ia.value === "" && ib.value === "") {
      setError(null);
      if (old && props.canDeleteResults) {
        void db.save({ ...old, _deleted: true }).then(
          () => announce(t.schedule.resultRemoved(label)),
          () => setError(t.errors.generic),
        );
      } else if (old) {
        ia.value = String(old.a);
        ib.value = String(old.b);
      }
      return;
    }
    if (ia.value === "" || ib.value === "") return setError(t.schedule.resultIncomplete(label));
    const a = Number(ia.value);
    const b = Number(ib.value);
    if (![a, b].every((x) => Number.isInteger(x) && x >= 0 && x <= 99)) return setError(t.schedule.resultInvalid(label));
    setError(null);
    // Unchanged: also keeps a "did not turn up" mark when somebody only tabs through.
    if (old && old.a === a && old.b === b) return;
    void saveResult(g, a, b);
  }

  function markAbsent(g: GameDoc, side: "A" | "B") {
    const score = parseScore(rules.forfeitScore)!;
    dialog.current?.close();
    // The button that opened the dialog disappears with the result; keep the focus in its row.
    document.getElementById(`row-${g._id}`)?.focus();
    void saveResult(g, side === "A" ? score.loser : score.winner, side === "A" ? score.winner : score.loser, side);
  }

  // Fixed widths (rem): entering a result must not move the columns. 0: the teams share the rest.
  const columns = [
    editing ? 7.75 : 5.5,
    editing ? 9.5 : 5,
    ...(showField ? [editing ? 5 : 3.5] : []),
    0,
    props.planOnly ? 3 : 9.5,
    0,
    ...(props.referees ? [8] : []),
    ...(editing || !props.planOnly ? [10.5] : []),
  ];

  return (
    <>
      {error && <p role="alert" className="error">{error}</p>}
      <SaveNotice message={message} />
      {canPlan && begun.size === 0 && (
        <p>
          <button type="button" className={games.length ? "button-secondary" : ""} disabled={busy} onClick={generate}>
            {games.length ? t.schedule.regenerate : t.schedule.generate}
          </button>
        </p>
      )}
      {canPlan && outdated && <p className="hint-box">{begun.size ? t.schedule.outdatedWithResults : t.schedule.outdated}</p>}
      {canPlan && (finalsChanged || (misplaced && !fieldsChanged)) && (
        <div className="hint-box">
          <p>{finalsChanged ? t.finals.outdated : t.finals.misplaced}</p>
          <button type="button" disabled={busy} onClick={updateFinals}>
            {t.finals.update}
          </button>
        </div>
      )}
      {canPlan && fieldsChanged && <p className="hint-box">{t.schedule.fieldsChanged}</p>}
      {canPlan && timesChanged && (!outdated || begun.size > 0) && (
        <div className="hint-box">
          <p>{t.schedule.timesChanged}</p>
          <button type="button" disabled={busy} onClick={updateTimes}>
            {t.schedule.updateTimes}
          </button>
        </div>
      )}
      {canPlan && sorted.length > 0 && (
        <div className="row-actions">
          <button type="button" id="edit-plan" className="button-secondary" aria-pressed={editing} onClick={() => setEditing(!editing)}>
            {t.schedule.edit}
          </button>
          {editing && (
            <button type="button" className="button-secondary" disabled={undo.length === 0 || busy} onClick={undoLast}>
              {t.schedule.undo}
            </button>
          )}
          {!props.planOnly && !editing && unfinished.length > 1 && (
            <button type="button" className="button-secondary" disabled={busy} onClick={() => void finish(unfinished, t.schedule.finishedAll(unfinished.length))}>
              {t.schedule.finishAll(unfinished.length)}
            </button>
          )}
        </div>
      )}
      {canPlan && editing && <p>{props.date ? t.schedule.editHint : t.schedule.editHintNoDate} {t.schedule.editHintNumber} {t.schedule.editHintSides} {showField && t.schedule.editHintField}</p>}
      {!props.planOnly && sorted.length > 0 && (
        <>
          <details open={filterOpen}>
            <summary>{t.publicPage.filter.title}</summary>
            {filter.fields}
          </details>
          {filter.status}
        </>
      )}
      {sorted.length === 0 ? (
        <p>{t.schedule.none}</p>
      ) : shown.length > 0 && (
        <div className="table-wrapper">
          <table className="data-table schedule" style={{ minWidth: `${columns.reduce((sum, c) => sum + (c || 7), 0)}rem` }}>
            <colgroup>
              {columns.map((c, i) => (
                <col key={i} style={c ? { width: `${c}rem` } : undefined} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th scope="col">{t.schedule.no}</th>
                <th scope="col">{t.schedule.time}</th>
                {showField && <th scope="col">{t.schedule.field}</th>}
                <th scope="col" className="team-a">{t.tournament.teamA}</th>
                <th scope="col" className="score-cell">{props.planOnly ? <span className="visually-hidden">{t.schedule.against}</span> : t.schedule.result}</th>
                <th scope="col">{t.tournament.teamB}</th>
                {props.referees && <th scope="col">{t.referees.one}</th>}
                {(editing || !props.planOnly) && <th scope="col">{t.schedule.actions}</th>}
              </tr>
            </thead>
            <tbody>
              {shown.map((g, i) => {
                const r = results.get(g._id);
                const doc = r?.fromProtocol ? undefined : entered.get(g._id);
                const na = side(g, "A");
                const nb = side(g, "B");
                const open = !g.teamA || !g.teamB;
                const group = groups > 1 && !g.final && teams.find((x) => x._id === g.teamA)?.group;
                return (
                  <tr key={g._id} className={drag.row(i, shown.length)}>
                    <td>
                      {editing && g.slot !== undefined && !fixed(g) ? (
                        <span className="place">
                          <span className="drag-handle" aria-hidden="true" {...drag.handle(i)}>
                            ⠿
                          </span>
                          <input
                            type="number"
                            id={`no-${g._id}`}
                            min={1}
                            max={games.length}
                            inputMode="numeric"
                            aria-label={t.schedule.numberOf(na, nb)}
                            defaultValue={numbers.get(g._id)}
                            key={numbers.get(g._id)}
                            onKeyDown={(e) => e.key === "Enter" && changeNumber(g, e.currentTarget)}
                            onBlur={(e) => changeNumber(g, e.currentTarget)}
                          />
                        </span>
                      ) : (
                        numbers.get(g._id)
                      )}
                      {g.final && <span className="note">{finalName(g.final)}</span>}
                      {group && <span className="note">{t.finals.group(group)}</span>}
                    </td>
                    <td>
                      {editing && g.start && g.slot! > 0 && !fixed(g) ? (
                        <input
                          type="time"
                          aria-label={t.schedule.timeOf(na, nb)}
                          defaultValue={localTime(g.start)}
                          key={g.start}
                          onBlur={(e) => changeTime(g, e.currentTarget)}
                        />
                      ) : (
                        formatTime(g.start)
                      )}
                    </td>
                    {showField && (
                      <td>
                        {editing && g.slot !== undefined && !fixed(g) ? (
                          <select id={`field-${g._id}`} aria-label={t.schedule.fieldOf(na, nb)} value={g.field ?? 1} onChange={(e) => moveToField(g, Number(e.currentTarget.value))}>
                            {Array.from({ length: fields }, (_, n) => (
                              <option key={n} value={n + 1}>{n + 1}</option>
                            ))}
                          </select>
                        ) : (
                          g.field
                        )}
                      </td>
                    )}
                    <td className="team-a">
                      {na}
                      {r?.noShow === "A" && <span className="note">{t.schedule.absentNote}</span>}
                    </td>
                    <td className="score-cell">
                      {props.planOnly ? (
                        "–"
                      ) : props.canEnterResults && !open && !props.protocol && !r?.fromProtocol && (!r?.final || canPlan) ? (
                        <span className="score-inputs" onBlur={(e) => onLeaveScore(g, e.currentTarget, e.relatedTarget)}>
                          <input type="number" min={0} max={99} inputMode="numeric" aria-label={t.schedule.goalsFor(na)} defaultValue={r?.a} key={`a-${doc?._rev}`} />
                          <span aria-hidden="true">:</span>
                          <input type="number" min={0} max={99} inputMode="numeric" aria-label={t.schedule.goalsFor(nb)} defaultValue={r?.b} key={`b-${doc?._rev}`} />
                        </span>
                      ) : r ? (
                        <strong>
                          {r.a} : {r.b}
                        </strong>
                      ) : (
                        "– : –"
                      )}
                    </td>
                    <td>
                      {nb}
                      {r?.noShow === "B" && <span className="note">{t.schedule.absentNote}</span>}
                      {r && !r.live && r.a === r.b && g.final && !open && (
                        <span className="note">{g.winner ? t.finals.goesOn(side(g, g.winner)) : t.finals.drawn}</span>
                      )}
                      {(props.disputed.get(g._id) ?? []).map((o) => (
                        <span key={o._rev} className="note">⚠ {t.schedule.disputed(o.a, o.b)}</span>
                      ))}
                      {canPlan && props.conflicts.has(g._id) && <span className="note">⚠ {t.finals.conflict}</span>}
                      {canPlan &&
                        !r &&
                        (warnings.get(g._id) ?? []).map((x) => (
                          <span key={x} className="note">
                            ⚠ {x === "back-to-back" ? t.schedule.backToBack(withoutBreak(g)) : x === "too-early" ? t.finals.tooEarly : t.schedule.sameSlot}
                          </span>
                        ))}
                    </td>
                    {props.referees && <td>{props.referees.get(g.refereeId ?? "") ?? ""}</td>}
                    {editing ? (
                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            id={`up-${g._id}`}
                            className="button-secondary small"
                            disabled={busy || fixed(g) || fixed(shown[i - 1])}
                            aria-label={t.schedule.earlier(na, nb)}
                            onClick={() => move(g, -1)}
                          >
                            ▲
                          </button>
                          <button
                            type="button"
                            id={`down-${g._id}`}
                            className="button-secondary small"
                            disabled={busy || fixed(g) || fixed(shown[i + 1])}
                            aria-label={t.schedule.later(na, nb)}
                            onClick={() => move(g, 1)}
                          >
                            ▼
                          </button>
                          <button
                            type="button"
                            id={`sides-${g._id}`}
                            className="button-secondary small"
                            disabled={busy || fixed(g)}
                            aria-label={t.schedule.swapSides(na, nb)}
                            onClick={() => changeSides(g)}
                          >
                            ⇄
                          </button>
                        </div>
                      </td>
                    ) : !props.planOnly && (
                      <td>
                        <div className="row-actions" id={`row-${g._id}`} tabIndex={-1}>
                          {props.protocol && (!open || r) && <Link id={`protocol-${g._id}`} to={`/t/${props.tournamentId}/game/${encodeURIComponent(g._id)}`} aria-label={t.schedule.protocolOf(na, nb)}>
                            {t.schedule.protocol}
                          </Link>}
                          {canPlan && r && !r.live && r.a === r.b && g.final && !open &&
                            (["A", "B"] as const).filter((s) => s !== g.winner).map((s) => (
                              <button key={s} type="button" className="button-plain" onClick={() => decide(g, s)}>
                                {t.finals.letGoOn(side(g, s))}
                              </button>
                            ))}
                          {props.canDeleteResults && doc && props.disputed.has(g._id) &&
                            [undefined, ...props.disputed.get(g._id)!].map((o) => (
                              <button key={o?._rev ?? "own"} type="button" className="button-plain" onClick={() => settle(g, o)}>
                                {t.schedule.settle((o ?? doc).a, (o ?? doc).b)}
                              </button>
                            ))}
                          {r?.final && <span>✓ {t.schedule.final}</span>}
                          {r?.live && <span>{t.schedule.live}</span>}
                          {r?.fromProtocol && !r.final && !r.live && <span>{t.schedule.ended}</span>}
                          {canPlan && doc && !doc.final && (
                            <button
                              type="button"
                              className="button-plain"
                              aria-label={t.schedule.finishOf(na, nb)}
                              onClick={() => {
                                document.getElementById(`row-${g._id}`)?.focus();
                                void finish([doc], t.schedule.finished(na, nb));
                              }}
                            >
                              {t.schedule.finish}
                            </button>
                          )}
                          {props.protocol && doc && props.canDeleteResults && (
                            <button
                              type="button"
                              className="button-plain"
                              aria-label={t.schedule.deleteResultOf(na, nb)}
                              onClick={() => {
                                document.getElementById(`row-${g._id}`)?.focus();
                                void run(async () => {
                                  await db.save({ ...doc, _deleted: true });
                                  announce(t.schedule.resultRemoved(`${na} – ${nb}`));
                                });
                              }}
                            >
                              {t.schedule.deleteResult}
                            </button>
                          )}
                          {props.canEnterResults && !open && !r && !props.running.has(g._id) && (
                            <button
                              type="button"
                              className="button-plain"
                              aria-label={t.schedule.absentOf(na, nb)}
                              onClick={() => setAbsent(g)}
                            >
                              {t.schedule.absent}
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!props.planOnly && filter.notes}
      <dialog ref={dialog} onClose={() => setAbsent(null)} aria-labelledby="absent-heading">
        {absent && (
          <>
            <h3 id="absent-heading" ref={question} tabIndex={-1}>{t.schedule.absentQuestion}</h3>
            <p>{t.schedule.absentExplain(rules.forfeitScore)}</p>
            <div className="dialog-actions">
              <button type="button" onClick={() => markAbsent(absent, "A")}>
                {name(absent.teamA)}
              </button>
              <button type="button" onClick={() => markAbsent(absent, "B")}>
                {name(absent.teamB)}
              </button>
              <button type="button" className="button-secondary" onClick={() => dialog.current?.close()}>
                {t.wizard.cancel}
              </button>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
