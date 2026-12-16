import { useEffect, useRef, useState } from "react";
import { annulledIds, type EventDoc } from "@tt/shared";
import { SaveNotice, useNotice } from "../components/SaveNotice.tsx";
import { t } from "../i18n.ts";
import { ClockLine } from "./Capture.tsx";
import { Finish } from "./Finish.tsx";
import { Lineup } from "./Lineup.tsx";
import { clockText, describe, hintText, periodName, periodsOf } from "./text.ts";
import type { GameProtocol } from "./useGameProtocol.ts";

/** The complete protocol: every event with corrections, and the steps to finish it. */
export function Log({ p, foreign }: { p: GameProtocol; foreign: boolean }) {
  const { state, names, events } = p;
  const { message, announce } = useNotice();
  const [changing, setChanging] = useState<EventDoc | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (changing) dialog.current?.showModal();
    else if (dialog.current?.open) {
      dialog.current.close();
      // The button that opened it may be gone (a corrected event stands in its place).
      if (!document.activeElement || document.activeElement === document.body) document.getElementById("events-heading")?.focus();
    }
  }, [changing]);

  const annulled = annulledIds(events);
  const replaced = new Set(events.filter((e) => e.corrects && e.type !== "UNDO" && !annulled.has(e._id)).map((e) => e.corrects));
  const shown = events.filter((e) => e.type !== "UNDO" && !replaced.has(e._id)).reverse();
  const periods = periodsOf(events);
  const editable = p.mayWrite && !state.closed;

  const teamBlock = (side: "A" | "B") => (
    <div>
      <h3>{names.team(side)}</h3>
      <p>
        {t.protocol.fouls} {state.fouls[side]}, {t.protocol.timeouts} {state.timeouts[side]}, {t.protocol.substitutions} {state.substitutions[side]}
      </p>
      {state.court[side].length > 0 && <p>{t.protocol.onCourtNow}: {state.court[side].map(names.player).join(", ")}</p>}
    </div>
  );

  return (
    <>
      <section aria-labelledby="score-heading" className="scoreboard">
        <h2 id="score-heading">{t.protocol.score}</h2>
        <p className="score">
          <span>{names.team("A")}</span> <strong>{state.goals.A}</strong> : <strong>{state.goals.B}</strong> <span>{names.team("B")}</span>
        </p>
        {state.begun && <ClockLine p={p} />}
        {state.begun && <div className="log-teams">{teamBlock("A")}{teamBlock("B")}</div>}
      </section>
      <div aria-live="polite">
        {foreign && <p className="hint-box">⚠ {t.protocol.otherDevice}</p>}
        {editable && state.hints.map((h) => <p key={h.id + h.side}>⚠ {hintText(h, names)}</p>)}
      </div>
      {p.error && <p role="alert" className="error">{p.error}</p>}
      <SaveNotice message={message} />

      <Finish p={p} announce={announce} />

      {editable && !state.ended && (p.squad("A").length > 0 || p.squad("B").length > 0) && (
        <details>
          <summary>{t.protocol.lineup}</summary>
          <Lineup p={p} sides={["A", "B"]} onSaved={announce} />
        </details>
      )}

      <section aria-labelledby="events-heading">
        <h2 id="events-heading" tabIndex={-1}>{t.protocol.events}</h2>
        {shown.length === 0 ? (
          <p>{t.protocol.noEvents}</p>
        ) : (
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">{t.protocol.time}</th>
                  <th scope="col">{t.protocol.event}</th>
                  {editable && <th scope="col">{t.schedule.actions}</th>}
                </tr>
              </thead>
              <tbody>
                {shown.map((e) => {
                  const struck = annulled.has(e._id);
                  const text = describe(e, names);
                  return (
                    <tr key={e._id}>
                      <td>
                        {periodName(periods.get(e._id) ?? "1")}
                        {e.clock !== undefined && `, ${clockText(e.clock)}`}
                      </td>
                      <td>
                        {struck ? <s>{text}</s> : text}
                        {struck && ` (${t.protocol.struck})`}
                        {e.corrects && ` (${t.protocol.corrected})`}
                        {e.cause && ` (${t.protocol.byItself})`}
                      </td>
                      {editable && (
                        <td>
                          <div className="row-actions" id={`actions-${e._id}`} tabIndex={-1}>
                            {struck ? (
                              <button
                                type="button"
                                className="button-plain"
                                aria-label={t.protocol.restoreOf(text)}
                                onClick={() => {
                                  // The pressed button disappears; keep the focus in its row.
                                  document.getElementById(`actions-${e._id}`)?.focus();
                                  p.restore(e);
                                  announce(t.protocol.restored(text));
                                }}
                              >
                                {t.protocol.restore}
                              </button>
                            ) : (
                              <>
                                {e.player && e.side && e.type !== "E" && (
                                  <button type="button" className="button-plain" aria-label={t.protocol.changePlayerOf(text)} onClick={() => setChanging(e)}>
                                    {t.protocol.changePlayer}
                                  </button>
                                )}
                                {e.type !== "START" && (
                                  <button
                                    type="button"
                                    className="button-plain"
                                    aria-label={t.protocol.strikeOf(text)}
                                    onClick={() => {
                                      document.getElementById(`actions-${e._id}`)?.focus();
                                      p.strike(e);
                                      announce(t.protocol.undone(text));
                                    }}
                                  >
                                    {t.protocol.strike}
                                  </button>
                                )}
                              </>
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
      </section>

      <dialog ref={dialog} onClose={() => setChanging(null)} aria-labelledby="change-heading">
        {changing && (
          <>
            <h2 id="change-heading">{t.protocol.changePlayerTitle(describe(changing, names))}</h2>
            <div className="lineup-players">
              {p.squad(changing.side!).map((player) => (
                <button
                  key={player._id}
                  type="button"
                  className="button-secondary"
                  aria-pressed={player._id === changing.player}
                  onClick={() => {
                    if (player._id !== changing.player) {
                      p.changePlayer(changing, player._id);
                      announce(t.protocol.playerChanged(names.player(player._id)));
                    }
                    setChanging(null);
                  }}
                >
                  {names.player(player._id)}
                </button>
              ))}
            </div>
            <div className="dialog-actions">
              <button type="button" className="button-secondary" onClick={() => setChanging(null)}>{t.wizard.cancel}</button>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
