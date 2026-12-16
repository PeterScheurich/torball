import { useEffect, useRef, useState } from "react";
import { ids, rulesProblem, slotMinutes, usualForfeit, withDefaults, type PlayerDoc, type Rules, type SettingDoc, type TieBreaker } from "@tt/shared";
import type { TournamentDb } from "../../data/tournamentDb.ts";
import { api, errorText } from "../../api.ts";
import { useAuth } from "../../auth.tsx";
import { t } from "../../i18n.ts";
import { SaveNotice, useNotice } from "../SaveNotice.tsx";

type NumberKey = "halfMinutes" | "halves" | "halftimeMinutes" | "betweenGamesMinutes" | "fields" | "pointsWin" | "pointsDraw" | "pointsLoss" | "noShowPenalty" | "maxSighted" | "maxPlayers" | "timeoutsPerHalf" | "timeoutSeconds" | "substitutionsPerHalf" | "goalDiffLimit";
type SwitchKey = "classification" | "singleDigitNumbers" | "international" | "stateDerbies" | "sideChange" | "goalDiffStop" | "overtime" | "silverGoal" | "confirmProtocol" | "showClock" | "showTimeouts" | "showThrows" | "showEightSeconds" | "showPenalties";
const TIMES: NumberKey[] = ["halfMinutes", "halves", "halftimeMinutes", "betweenGamesMinutes"];
const DISPLAY: SwitchKey[] = ["showClock", "showTimeouts", "showThrows", "showEightSeconds", "showPenalties"];
const SCORING: NumberKey[] = ["pointsWin", "pointsDraw", "pointsLoss", "noShowPenalty"];

/**
 * The rules, saved field by field when a field is left (no save button), each save announced.
 * What the schedule needs comes first; scoring is folded while setting up, where the usual values fit.
 */
export function RulesForm(props: {
  rules: Rules;
  canEdit: boolean;
  /** The tournament has started: only what the referee display shows can still be changed. */
  locked?: boolean;
  foldScoring?: boolean;
  /** Saves the changed fields. Resolves to false if the person decided otherwise. */
  onSave(change: Partial<Rules>): Promise<boolean | void>;
  /** Module "protocol": its rules are shown. */
  protocol: boolean;
}) {
  const { message, announce } = useNotice();
  const [bad, setBad] = useState<{ key: keyof Rules; label: string; text: string } | null>(null);
  const { rules, canEdit } = props;

  async function save<K extends keyof Rules>(key: K, value: Rules[K], label: string, done = t.rules.saved(label)) {
    if (rules[key] === value) return setBad((b) => (b?.key === key ? null : b));
    if (value === "" || rulesProblem({ ...rules, [key]: value })) {
      return setBad({ key, label, text: t.rules.invalid });
    }
    setBad((b) => (b?.key === key ? null : b));
    try {
      const saved = await props.onSave({
        [key]: value,
        // National or international: the usual no-show score follows unless somebody set their own.
        ...(key === "international" && rules.forfeitScore === usualForfeit(!value) ? { forfeitScore: usualForfeit(value === true) } : {}),
      });
      if (saved !== false) announce(done);
    } catch (err) {
      setBad({ key, label, text: errorText(err, t.errors) });
    }
  }

  const invalid = (key: keyof Rules) => (bad?.key === key ? { "aria-invalid": true, "aria-describedby": "rule-error" } : {});
  const error = (key: keyof Rules) => bad?.key === key && <p role="alert" className="error" id="rule-error"><span className="visually-hidden">{bad.label}: </span>{bad.text}</p>;

  /** `on` false: the field keeps its place but has no meaning at the moment. */
  const number = (key: NumberKey, on = true) => (
    <tr key={key}>
      <th scope="row">
        <label htmlFor={`rule-${key}`}>{t.rules[key]}</label>
      </th>
      <td>
        <div className="with-error">
        <input
          id={`rule-${key}`}
          type="number"
          inputMode="numeric"
          defaultValue={rules[key]}
          key={`${key}-${rules[key]}`}
          disabled={!on}
          {...invalid(key)}
          onBlur={(e) => void save(key, e.currentTarget.value === "" ? NaN : Number(e.currentTarget.value), t.rules[key])}
        />
        {error(key)}
        </div>
      </td>
    </tr>
  );

  const toggle = (key: SwitchKey, hint?: string, on = true) => (
    <tr key={key}>
      <th scope="row">
        <label htmlFor={`rule-${key}`}>{t.rules[key]}</label>
      </th>
      <td>
        <input
          id={`rule-${key}`}
          type="checkbox"
          checked={rules[key]}
          disabled={!on}
          aria-describedby={hint ? `hint-${key}` : undefined}
          onChange={(e) => void save(key, e.currentTarget.checked, t.rules[key])}
        />
        {hint && <span id={`hint-${key}`} className="note">{hint}</span>}
        {error(key)}
      </td>
    </tr>
  );

  // The order after a tie. The row moves, the focus goes with it to a button that still does something.
  const moved = useRef<{ key: TieBreaker; by: number } | null>(null);
  const busy = useRef(false);
  const ranking = rules.tieBreakers.join();
  useEffect(() => {
    if (!moved.current) return;
    const { key, by } = moved.current;
    moved.current = null;
    const [first, second] = [by, -by].map((x) => document.getElementById(`tie-${key}-${x}`) as HTMLButtonElement | null);
    (first?.disabled ? second : first)?.focus();
  }, [ranking]);

  async function move(key: TieBreaker, by: number) {
    if (busy.current) return;
    busy.current = true;
    const order = rules.tieBreakers.filter((x) => x !== key);
    const place = rules.tieBreakers.indexOf(key) + by;
    order.splice(place, 0, key);
    moved.current = { key, by };
    await save("tieBreakers", order, t.rules.ranking, t.rules.movedTo(t.rules.tieBreakers[key], place + 1));
    busy.current = false;
  }

  const tieBreakers = (
    <>
      <h3>{t.rules.ranking}</h3>
      <p>{t.rules.rankingHint}</p>
      <ol className="rank">
        {rules.tieBreakers.map((key, i) => (
          <li key={key}>
            <span>
              {i + 1}. {t.rules.tieBreakers[key]}
            </span>
            {[-1, 1].map((by) => (
              <button
                key={by}
                type="button"
                id={`tie-${key}-${by}`}
                className="button-secondary small"
                disabled={by < 0 ? i === 0 : i === rules.tieBreakers.length - 1}
                aria-label={by < 0 ? t.rules.moveUp(t.rules.tieBreakers[key]) : t.rules.moveDown(t.rules.tieBreakers[key])}
                onClick={() => void move(key, by)}
              >
                {by < 0 ? "▲" : "▼"}
              </button>
            ))}
          </li>
        ))}
      </ol>
      {error("tieBreakers")}
    </>
  );

  const squads = (
    <>
      <h3>{t.rules.squads}</h3>
      <table className="form-table">
        <tbody>
          {number("maxPlayers")}
          {number("maxSighted")}
          {toggle("singleDigitNumbers")}
          {toggle("classification", t.rules.classificationHint)}
        </tbody>
      </table>
    </>
  );

  const protocol = props.protocol && (
    <>
      <h3>{t.rules.protocol}</h3>
      <table className="form-table">
        <tbody>
          {toggle("sideChange", t.rules.sideChangeHint)}
          {number("timeoutsPerHalf")}
          {number("timeoutSeconds")}
          {number("substitutionsPerHalf")}
          {toggle("goalDiffStop")}
          {number("goalDiffLimit", rules.goalDiffStop)}
          {toggle("overtime")}
          {toggle("silverGoal", t.rules.silverGoalHint, rules.overtime)}
          {toggle("confirmProtocol", t.rules.confirmProtocolHint)}
        </tbody>
      </table>
    </>
  );

  const display = props.protocol && (
    <>
      <h3>{t.rules.displayTitle}</h3>
      <p>{t.rules.displayHint}</p>
      <table className="form-table">
        <tbody>{DISPLAY.map((key) => toggle(key))}</tbody>
      </table>
    </>
  );

  const scoring = (
    <table className="form-table">
      <tbody>
        {SCORING.map((key) => number(key))}
        <tr>
          <th scope="row">
            <label htmlFor="rule-forfeit">{t.rules.forfeitScore}</label>
          </th>
          <td>
            <input
              id="rule-forfeit"
              defaultValue={rules.forfeitScore}
              key={`forfeit-${rules.forfeitScore}`}
              {...invalid("forfeitScore")}
              onBlur={(e) => void save("forfeitScore", e.currentTarget.value.trim(), t.rules.forfeitScore)}
            />
            {error("forfeitScore")}
          </td>
        </tr>
      </tbody>
    </table>
  );

  return (
    <>
      <SaveNotice message={message} />
      <fieldset disabled={!canEdit || props.locked} className="plain-fieldset">
        <h3>{t.rules.flow}</h3>
        <table className="form-table">
          <tbody>
            <tr>
              <th scope="row">
                <label htmlFor="rule-startTime">{t.rules.startTime}</label>
              </th>
              <td>
                <input
                  id="rule-startTime"
                  type="time"
                  defaultValue={rules.startTime}
                  key={`start-${rules.startTime}`}
                  {...invalid("startTime")}
                  onBlur={(e) => void save("startTime", e.currentTarget.value, t.rules.startTime)}
                />
                {error("startTime")}
              </td>
            </tr>
            {number("fields")}
            {toggle("international", t.rules.internationalHint)}
            {toggle("stateDerbies", t.rules.stateDerbiesHint)}
            {TIMES.map((key) => number(key))}
          </tbody>
        </table>
      </fieldset>
      <p>{t.rules.slotTotal(slotMinutes(rules))}</p>
      {props.foldScoring ? (
        <details>
          <summary>{t.rules.scoringFolded(rules.pointsWin, rules.pointsDraw, rules.pointsLoss)}</summary>
          <fieldset disabled={!canEdit || props.locked} className="plain-fieldset">{scoring}</fieldset>
        </details>
      ) : (
        <>
        <fieldset disabled={!canEdit || props.locked} className="plain-fieldset">
          <h3>{t.rules.scoring}</h3>
          {scoring}
          {tieBreakers}
          {squads}
          {protocol}
        </fieldset>
        <fieldset disabled={!canEdit} className="plain-fieldset">{display}</fieldset>
        </>
      )}
    </>
  );
}

/** The rules of one tournament. */
export function RulesSection({ tournamentId, db, doc, players, started, ...form }: {
  tournamentId: string;
  db: TournamentDb;
  rules: Rules;
  doc?: SettingDoc<Partial<Rules>>;
  canEdit: boolean;
  foldScoring?: boolean;
  players: PlayerDoc[];
  protocol: boolean;
  /** There is a result or a match record: the rules stay as they are. */
  started: boolean;
}) {
  const { me } = useAuth();
  const { message, announce } = useNotice();
  const [error, setError] = useState<string | null>(null);
  // Counts up to start the form afresh, without the message about a value that is gone.
  const [applied, setApplied] = useState(0);

  async function save(change: Partial<Rules>) {
    // Health data that is no longer needed does not stay behind.
    if (change.classification === false) {
      const concerned = players.filter((p) => p.classification);
      if (concerned.length && !window.confirm(t.rules.classificationOff(concerned.length))) return false;
      for (const { classification: _gone, ...p } of concerned) await db.save<PlayerDoc>(p);
    }
    await db.save<SettingDoc<Partial<Rules>>>({
      ...(doc ?? { _id: ids.rules, docType: "setting", tournamentId }),
      value: { ...doc?.value, ...change },
    });
  }

  async function applyStandard() {
    const x = t.standardRules;
    setError(null);
    try {
      // How often the teams meet belongs to the mode of this tournament and stays.
      const { mode: _mode, ...next } = withDefaults((await api<{ value: Partial<Rules> }>("GET", "/standard-rules")).value);
      const same = (Object.keys(next) as (keyof typeof next)[]).every((k) => String(next[k]) === String(form.rules[k]));
      if (same) return announce(x.applySame);
      if (!window.confirm(x.applyConfirm) || (await save(next)) === false) return;
      setApplied((n) => n + 1);
      announce(x.applied);
    } catch (err) {
      setError(errorText(err, t.errors));
    }
  }

  return (
    <>
      {started && form.canEdit && <p className="hint-box">{t.rules.locked} {form.protocol && t.rules.lockedDisplay}</p>}
      <RulesForm key={applied} {...form} locked={started} onSave={save} />
      {/* Only with an account, and not while setting up: a new tournament has just received its copy. */}
      {me && form.canEdit && !started && !form.foldScoring && (
        <section>
          <h3>{t.standardRules.title}</h3>
          <p id="apply-standard-hint">{t.standardRules.applyHint}</p>
          <button type="button" className="button-secondary" aria-describedby="apply-standard-hint" onClick={() => void applyStandard()}>
            {t.standardRules.apply}
          </button>
          <SaveNotice message={message} />
          {error && <p role="alert" className="error">{error}</p>}
        </section>
      )}
    </>
  );
}
