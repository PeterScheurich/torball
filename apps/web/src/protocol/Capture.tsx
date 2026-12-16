import { useEffect, useRef, useState } from "react";
import {
  deadlineNow,
  inputOpen,
  KEYBOARD,
  keyOf,
  NO_INPUT,
  NUMBERS_NEEDED,
  otherSide,
  periodSeconds,
  playedSeconds,
  press,
  type Command,
  type EventDoc,
  type InputKey,
  type InputState,
  type ProtocolAction,
  type Side,
} from "@tt/shared";
import { SaveNotice, useNotice } from "../components/SaveNotice.tsx";
import { t } from "../i18n.ts";
import { useBarePage, useFullscreen, useNow, useWakeLock } from "./hooks.ts";
import { Lineup } from "./Lineup.tsx";
import { SubstitutionDialog } from "./SubstitutionDialog.tsx";
import { clockText, describe, hintText, numberOnly, periodName } from "./text.ts";
import type { GameProtocol } from "./useGameProtocol.ts";

/**
 * The live view: one screen without scrolling on a notebook, big, and nothing else around it. Every
 * button has a key; both feed the same state machine (protocolInput.ts).
 */
export function Capture({ p, foreign, onLog, onDisplay }: { p: GameProtocol; foreign: boolean; onLog: () => void; onDisplay: () => void }) {
  const { state, names } = p;
  const rules = p.data.rules;
  const { message, announce } = useNotice();
  const [input, setInputState] = useState<InputState>(NO_INPUT);
  const [substitution, setSubstitution] = useState<Side | null>(null);
  const [changeLineup, setChangeLineup] = useState(false);
  const { full, toggle } = useFullscreen();
  useBarePage();
  useWakeLock();

  // The current input outside of React's state: commands must run exactly once per key, never inside
  // a state updater (in development React runs those twice and booked events double).
  const inputNow = useRef(input);
  const setInput = (s: InputState) => {
    inputNow.current = s;
    setInputState(s);
  };

  const left: Side = state.swapped ? "B" : "A";
  const right = otherSide(left);
  const hasSquad = (side: Side) => p.squad(side).length > 0;
  const lineupMissing = !state.ended && (["A", "B"] as const).some((s) => hasSquad(s) && state.court[s].length !== 3);

  /** A goal, a foul and so on are whistled off: the clock stops by itself. Restarting stays manual. */
  function withStop(e: EventDoc | undefined) {
    if (e && p.now().running) p.record("STOP", { cause: e._id });
  }

  function book(side: Side, action: ProtocolAction, players: string[]) {
    const before = p.now();
    const [first, second] = players;
    let e: EventDoc | undefined;
    switch (action) {
      case "throw":
        e = p.record("W", { side, player: first });
        break;
      case "shootout":
        e = p.record("FW", { side, player: first });
        break;
      case "control":
        e = p.record("K", { side });
        break;
      case "goal":
        withStop((e = p.record("G", { side, player: first })));
        break;
      case "ownGoal":
        withStop((e = p.record("G", { side, ownGoal: true })));
        break;
      case "foul":
        withStop((e = p.record("F", { side, player: first })));
        break;
      case "freeThrow":
        withStop((e = p.record("S", { side })));
        break;
      case "penalty":
        withStop((e = p.record("P", { side })));
        break;
      case "timeout":
        withStop((e = p.record("T", { side })));
        break;
      case "techTimeout":
        withStop((e = p.record("TT", { side })));
        break;
      case "substitution":
        e = p.record("E", { side, playerOut: first, player: second });
        break;
    }
    if (!e) return;
    const court = before.court[side];
    const off =
      court.length === 3 &&
      (action === "substitution"
        ? !court.includes(first!)
          ? t.protocol.notOnCourt(names.player(first))
          : court.includes(second!)
            ? t.protocol.alreadyOnCourt(names.player(second))
            : ""
        : first && !court.includes(first)
          ? t.protocol.notOnCourt(names.player(first))
          : "");
    say(e, off || "");
  }

  function say(e: EventDoc, more = "") {
    const now = p.now();
    const score = e.type === "G" ? ` ${t.protocol.scoreSpoken(now.goals[left], now.goals[right])}` : "";
    announce(`${describe(e, names)}.${score}${more ? " " + more : ""}`);
  }

  /** Shirt numbers to players; a team without a squad is recorded by number alone. */
  function players(side: Side, numbers: string[]): string[] | null {
    const squad = p.squad(side);
    const found: string[] = [];
    for (const n of numbers) {
      const player = squad.length ? squad.find((x) => x.number === Number(n))?._id : numberOnly(p.teamId(side) ?? "", n);
      if (!player) {
        announce(t.protocol.unknownNumber(n, names.team(side)));
        return null;
      }
      found.push(player);
    }
    return found;
  }

  function run(c: Command) {
    switch (c.do) {
      case "clock": {
        const now = p.now();
        if (now.ended) return announce(t.protocol.alreadyEnded);
        const e = p.record(now.running ? "STOP" : "GO");
        if (e) say(e);
        return;
      }
      case "halftime": {
        if (Number(p.now().period) >= rules.halves || !/^\d$/.test(p.now().period)) return announce(t.protocol.noMoreHalves);
        const e = p.record("B");
        if (e) announce(rules.sideChange ? t.protocol.halftimeSwapped : t.protocol.halftimeBooked);
        return;
      }
      case "undo": {
        const e = p.undoLast();
        return announce(e ? t.protocol.undone(describe(e, names)) : t.protocol.nothingToUndo);
      }
      case "book": {
        const ids = players(c.side, c.numbers);
        if (ids) book(c.side, c.action, ids);
      }
    }
  }

  function onKey(k: InputKey) {
    if (!p.mayWrite) return;
    // A is always the team on the left of the screen, B the one on the right.
    if (k.key === "side") k = { key: "side", side: k.side === "A" ? left : right };
    const current = inputNow.current;
    if (k.key === "action" && k.action === "goal" && !current.action) {
      // "Goal" right after a throw: to that throw, the player is known.
      const open = p.now().openThrow;
      if (open?.side && (!current.side || current.side === open.side)) {
        setInput({ ...NO_INPUT, side: open.side });
        const e = p.record("G", { side: open.side, player: open.player, throwId: open._id });
        withStop(e);
        if (e) say(e);
        return;
      }
    }
    const r = press(current, k, rules.singleDigitNumbers);
    setInput(r.state);
    if (r.discarded) announce(t.protocol.discarded);
    if (r.command) run(r.command);
  }

  function tapPlayer(side: Side, player: string) {
    const { action, side: chosen } = inputNow.current;
    setInput({ ...NO_INPUT, side });
    book(side, action && chosen === side && NUMBERS_NEEDED[action] === 1 ? action : "throw", [player]);
  }

  // An input left open for ten seconds is a slip; the next key must not be added to it.
  useEffect(() => {
    if (!inputOpen(input)) return;
    const timer = window.setTimeout(() => {
      setInput({ ...NO_INPUT, side: inputNow.current.side });
      announce(t.protocol.discardedLate);
    }, 10_000);
    return () => window.clearTimeout(timer);
  }, [input, announce]);

  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    const target = e.target as HTMLElement;
    if (target.closest("input, select, textarea, dialog")) return;
    // Somebody who moved to a button with Tab wants to press that button.
    if ((e.key === " " || e.key === "Enter") && target.closest("button, a, summary")) return;
    const k = KEYBOARD[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!k) return;
    e.preventDefault();
    onKey(k);
  };
  useEffect(() => {
    const listener = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  // The screen flashes once when a new violation appears: in the heat of the game a line of text is
  // easily missed. The text itself is announced, the flash is only an addition.
  const violations = state.hints.filter((h) => h.id !== "lineupMissing" && h.id !== "lineupIncomplete").map((h) => hintText(h, names));
  const known = useRef<Set<string> | undefined>(undefined);
  const [flash, setFlash] = useState(0);
  const list = violations.join("|");
  useEffect(() => {
    const before = known.current;
    known.current = new Set(violations);
    if (before && violations.some((v) => !before.has(v))) setFlash((n) => n + 1);
  }, [list]);

  const action = (a: ProtocolAction) => (
    <button key={a} type="button" aria-disabled={!input.side && !(a === "goal" && state.openThrow)} aria-pressed={NUMBERS_NEEDED[a] ? input.action === a : undefined} onClick={() => (input.side || (a === "goal" && state.openThrow) ? onKey({ key: "action", action: a }) : announce(t.protocol.chooseTeam))}>
      {keyOf(a) && <kbd aria-hidden="true">{keyOf(a)}</kbd>} {t.protocol.actions[a]}
    </button>
  );

  const lastPeriod = !/^\d$/.test(state.period) || Number(state.period) >= rules.halves;
  const tied = state.goals.A === state.goals.B;
  const canOvertime = rules.overtime && lastPeriod && tied && !state.ended && state.period !== "V2" && state.period !== "FW";
  const shootout = rules.overtime && lastPeriod;

  const team = (side: Side) => (
    <div className={`cap-team ${side === left ? "cap-left" : "cap-right"}`}>
      <button type="button" className="cap-teamname" aria-pressed={input.side === side} onClick={() => onKey({ key: "side", side: side === left ? "A" : "B" })}>
        <kbd aria-hidden="true">{side === left ? "A" : "B"}</kbd> <span>{names.team(side)}</span>
      </button>
      <p className="cap-counts">
        <span className={state.fouls[side] >= 3 ? "alarm" : undefined}>{t.protocol.fouls} <strong>{state.fouls[side]}</strong></span>
        <span>{t.protocol.timeouts} <strong>{state.timeouts[side]}/{rules.timeoutsPerHalf}</strong></span>
        <span>{t.protocol.substitutions} <strong>{state.substitutions[side]}/{rules.substitutionsPerHalf}</strong></span>
      </p>
    </div>
  );

  const court = (side: Side) => {
    const ids = hasSquad(side) ? state.court[side] : Array.from({ length: 9 }, (_, i) => numberOnly(p.teamId(side) ?? "", String(i + 1)));
    return (
      <section className={`cap-court ${side === left ? "cap-left" : "cap-right"}`} aria-label={t.protocol.onCourt(names.team(side))}>
        <h2>{t.protocol.onCourt(names.team(side))}</h2>
        <div className={hasSquad(side) ? "cap-players" : "cap-players cap-numbers"}>
          {ids.map((id) => {
            const player = p.squad(side).find((x) => x._id === id);
            const count = state.throws[side].player === id ? state.throws[side].count : 0;
            return (
              <button key={id} type="button" onClick={() => tapPlayer(side, id)} aria-label={`${names.player(id)}${count ? `, ${t.protocol.throwsInRow(count)}` : ""}`}>
                {count > 0 && <span className={count > 3 ? "cap-badge cap-badge-alarm" : "cap-badge"}>{t.protocol.throwShort(count)}</span>}
                <span className="cap-number">{player ? (player.number ?? "–") : id.split("#")[1]}</span>
                {player && <span className="cap-name">{player.lastName}</span>}
              </button>
            );
          })}
        </div>
        {hasSquad(side) && (
          <p className="row-actions">
            <button type="button" className="button-secondary small" onClick={() => setSubstitution(side)}>{t.protocol.substitute}</button>
          </p>
        )}
      </section>
    );
  };

  const no = p.game && p.number;
  return (
    // A click must not leave the focus on the button: the next press of the space bar would press it
    // again instead of stopping the clock.
    <div className="capture" onMouseDown={(e) => (e.target as HTMLElement).closest("button") && e.preventDefault()}>
      {flash > 0 && <div key={flash} className="cap-flash" aria-hidden="true" />}
      <h1 className="visually-hidden">{t.protocol.title(names.team("A"), names.team("B"))}</h1>
      <div className="cap-bar">
        <span>
          {no ? t.protocol.gameNo(no) : ""} {state.recorder && `· ${t.protocol.recordedBy(state.recorder)}`}
        </span>
        <span className="row-actions">
          <button type="button" className="button-secondary small cap-wide" onClick={toggle}>{full ? t.protocol.fullscreenOff : t.protocol.fullscreen}</button>
          <button type="button" className="button-secondary small cap-wide" onClick={onDisplay}>{t.protocol.openDisplay}</button>
          <button type="button" className="button-secondary small" onClick={onLog}>{t.protocol.toLog}</button>
        </span>
      </div>

      <section className="cap-score" aria-label={t.protocol.score}>
        {team(left)}
        <div className="cap-middle">
          <p className="cap-goals">
            {state.goals[left]} : {state.goals[right]}
          </p>
          <ClockLine p={p} />
        </div>
        {team(right)}
      </section>
      <DeadlineBar p={p} left={left} />

      <div className="cap-line">
      <p className={`cap-input ${input.side ? (input.side === left ? "cap-left" : "cap-right") : ""}`} role="status">
        {!input.side ? (
          t.protocol.noTeam
        ) : (
          <>
            <strong>{names.team(input.side)}</strong>: {input.action ? t.protocol.actions[input.action] : t.protocol.ready}
            {(input.numbers.length > 0 || input.typing) && ` · ${[...input.numbers, input.typing].filter(Boolean).join(" → ")}`}
            {input.action && ` · ${rules.singleDigitNumbers ? t.protocol.typeNumber : t.protocol.typeNumberOk}`}
          </>
        )}
      </p>
      <SaveNotice message={message} />
      </div>
      {p.error && <p role="alert" className="error">{p.error}</p>}
      <div className="cap-hints" aria-live="polite">
        {p.sync.signedOut && <p className="alarm">⚠ {t.protocol.signedOut}</p>}
        {!p.sync.online && <p>{t.protocol.offline}</p>}
        {foreign && <p className="alarm">⚠ {t.protocol.otherDevice}</p>}
        {violations.map((v) => (
          <p key={v} className="alarm">⚠ {v}</p>
        ))}
      </div>

      {(lineupMissing || changeLineup) && !state.ended && <Lineup p={p} sides={[left, right]} onSaved={announce} onClose={lineupMissing ? undefined : () => setChangeLineup(false)} />}

      <div className="cap-grid">
        {court(left)}
        <section className="cap-actions" aria-label={t.protocol.actionsLabel}>
          <div className="cap-buttons">
            {(["goal", "throw", "control", "foul", "freeThrow", "penalty", "timeout", "techTimeout", "ownGoal"] as const).map(action)}
            {shootout && action("shootout")}
            {!rules.singleDigitNumbers && (
              <button type="button" onClick={() => onKey({ key: "ok" })}>
                <kbd aria-hidden="true">Enter</kbd> OK
              </button>
            )}
          </div>
          <button type="button" className="cap-clock" onClick={() => onKey({ key: "clock" })}>
            <kbd aria-hidden="true">{t.protocol.spaceBar}</kbd> {state.running ? t.protocol.stop : t.protocol.start}
          </button>
          <div className="cap-buttons">
            {!lastPeriod && (
              <button type="button" onClick={() => onKey({ key: "halftime" })}>
                <kbd aria-hidden="true">H</kbd> {t.protocol.halftime}
              </button>
            )}
            {canOvertime && (
              <button
                type="button"
                onClick={() => {
                  if (p.record("OT")) announce(t.protocol.overtimeBooked);
                }}
              >
                {t.protocol.overtime}
              </button>
            )}
            {lastPeriod && !state.ended && (
              <button
                type="button"
                onClick={() => {
                  if (!window.confirm(tied && rules.overtime ? t.protocol.endConfirmTied : t.protocol.endConfirm)) return;
                  if (p.record("END")) onLog();
                }}
              >
                {t.protocol.end}
              </button>
            )}
            <button type="button" className="cap-undo" onClick={() => onKey({ key: "undo" })}>
              <kbd aria-hidden="true">⌫</kbd> {t.protocol.undo}
            </button>
            <button type="button" onClick={() => p.record("SWAP") && announce(t.protocol.swapped)}>{t.protocol.swap}</button>
          </div>
        </section>
        {court(right)}
      </div>

      <div className="cap-foot">
        <LastEvents p={p} />
        {!lineupMissing && !changeLineup && !state.ended && (hasSquad("A") || hasSquad("B")) && (
          <button type="button" className="button-secondary small" onClick={() => setChangeLineup(true)}>{t.protocol.changeLineup}</button>
        )}
      </div>

      <SubstitutionDialog
        p={p}
        side={substitution}
        onClose={() => setSubstitution(null)}
        onBook={(out, player) => {
          const side = substitution!;
          setSubstitution(null);
          setInput({ ...NO_INPUT, side });
          book(side, "substitution", [out, player]);
        }}
      />
    </div>
  );
}

function LastEvents({ p }: { p: GameProtocol }) {
  const last = p.effective.slice(-4).reverse();
  return (
    <section aria-label={t.protocol.lastEvents}>
      <h2>{t.protocol.lastEvents}</h2>
      {last.length === 0 && <p>{t.protocol.noEvents}</p>}
      <ol className="cap-events">
        {last.map((e) => (
          <li key={e._id}>
            {describe(e, p.names)}
            {e.clock !== undefined && <span className="cap-time"> ({clockText(e.clock)})</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Period, time left and whether the clock runs. Not a live region: it would talk all the time. */
export function ClockLine({ p }: { p: GameProtocol }) {
  const now = useNow();
  const { state } = p;
  const total = periodSeconds(state.period, p.data.rules);
  const left = total === undefined ? undefined : total - playedSeconds(state, now);
  const status = state.ended ? "ended" : state.running ? "running" : !state.started ? "notStarted" : state.paused ? "paused" : "stopped";
  const timeoutLeft = state.timeout ? p.data.rules.timeoutSeconds - Math.floor(Math.max(0, now - state.timeout.since) / 1000) : undefined;
  return (
    <>
      <p className="cap-period">
        {periodName(state.period)}
        {left !== undefined && (
          <>
            {" · "}
            {t.protocol.timeLeft} <strong className={left < 0 ? "cap-rest alarm" : "cap-rest"}>{clockText(left)}</strong>
          </>
        )}
      </p>
      <p className={`cap-status cap-${status}`}>{t.protocol.status[status]}</p>
      {left !== undefined && left < 0 && state.running && <p className="alarm">{t.protocol.overhang}</p>}
      {timeoutLeft !== undefined && state.timeout!.side && (
        <p>{timeoutLeft > 0 ? t.protocol.timeoutLeft(p.names.team(state.timeout!.side), timeoutLeft) : <span className="alarm">{t.protocol.timeoutOver(p.names.team(state.timeout!.side))}</span>}</p>
      )}
    </>
  );
}

function DeadlineBar({ p, left }: { p: GameProtocol; left: Side }) {
  const now = useNow();
  const d = deadlineNow(p.state, now);
  const where = !d ? "" : !d.side ? "cap-both" : d.side === left ? "cap-left" : "cap-right";
  return (
    <div className={`cap-deadline ${where} ${d && d.left <= 0 ? "cap-over" : ""}`}>
      {d ? (
        <p>
          <strong>{d.left}</strong> {d.side ? t.protocol.deadline[d.kind](p.names.team(d.side)) : t.protocol.deadline.throw("")}
        </p>
      ) : (
        <p className="cap-idle">{t.protocol.deadlineIdle}</p>
      )}
    </div>
  );
}
