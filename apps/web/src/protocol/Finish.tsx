import { useState, type FormEvent } from "react";
import type { Side } from "@tt/shared";
import { useAuth } from "../auth.tsx";
import { t } from "../i18n.ts";
import type { GameProtocol } from "./useGameProtocol.ts";

/**
 * The way to a finished protocol (spec 7.4): final whistle, sign and close; then the lead confirms
 * if the tournament asks for it. Change of recorder, protest and the lead's decision sit here too.
 */
export function Finish({ p, announce }: { p: GameProtocol; announce: (text: string) => void }) {
  const { state, names } = p;
  const { me } = useAuth();
  const [signature, setSignature] = useState<string | null>(null);
  const name = signature ?? state.recorder ?? "";
  const protests = p.effective.filter((e) => e.type === "PROTEST");
  const confirmRule = p.data.rules.confirmProtocol;

  function close(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !window.confirm(t.protocol.closeConfirm)) return;
    if (p.record("FIN", { name: name.trim() })) announce(t.protocol.closed);
  }

  return (
    <section aria-labelledby="finish-heading">
      <h2 id="finish-heading">{t.protocol.finish}</h2>
      {protests.map((e) => (
        <p key={e._id} className="hint-box">{t.protocol.protestShown(names.team(e.side!), e.text ?? "")}</p>
      ))}
      {state.ruling && (
        <p className="hint-box">
          {state.ruling.a !== undefined && `${t.protocol.ruledResult(state.ruling.a, state.ruling.b ?? 0)} `}
          {state.ruling.text}
        </p>
      )}
      {!state.ended && !state.closed && <p>{t.protocol.notEnded}</p>}
      {p.mayWrite && state.begun && !state.ended && !state.closed && (
        <p>
          <button
            type="button"
            onClick={() => {
              if (window.confirm(t.protocol.endConfirm) && p.record("END")) announce(t.protocol.ended);
            }}
          >
            {t.protocol.end}
          </button>
        </p>
      )}
      {state.ended && !state.closed && p.mayWrite && (
        <form onSubmit={close} className="inline-form">
          <div className="field">
            <label htmlFor="signature">{t.protocol.signature}</label>
            <input id="signature" required value={name} onChange={(e) => setSignature(e.currentTarget.value)} />
          </div>
          <button type="submit">{t.protocol.closeProtocol}</button>
        </form>
      )}
      {state.closed && (
        <>
          <p>
            {t.protocol.closedBy(state.signedBy ?? "?")}{" "}
            {confirmRule && (state.confirmed ? t.protocol.confirmedBy(state.confirmed.name ?? t.roles.lead!) : t.protocol.confirmMissing)}
          </p>
          {p.isLead && (
            <div className="row-actions">
              {confirmRule && !state.confirmed && (
                <button type="button" onClick={() => void p.decide("confirm", { name: me?.name }).then((ok) => ok && announce(t.protocol.confirmed))}>
                  {t.protocol.confirm}
                </button>
              )}
              <button
                type="button"
                className="button-secondary"
                onClick={() => window.confirm(t.protocol.reopenConfirm) && void p.decide("reopen").then((ok) => ok && announce(t.protocol.reopened))}
              >
                {t.protocol.reopen}
              </button>
            </div>
          )}
        </>
      )}
      {p.mayWrite && state.begun && !state.closed && (
        <details>
          <summary>{t.protocol.special}</summary>
          <Handover p={p} announce={announce} />
          <Protest p={p} announce={announce} />
        </details>
      )}
      {p.isLead && (
        <details>
          <summary>{t.protocol.ruling}</summary>
          <Ruling p={p} announce={announce} />
        </details>
      )}
    </section>
  );
}

/** 0 to 99, or undefined. */
const goals = (s: string) => (/^\d{1,2}$/.test(s.trim()) ? Number(s) : undefined);

type Part = { p: GameProtocol; announce: (text: string) => void };

function Handover({ p, announce }: Part) {
  const [name, setName] = useState("");
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || !p.record("HANDOVER", { name: name.trim() })) return;
        setName("");
        announce(t.protocol.handoverDone(name.trim()));
      }}
    >
      <div className="field">
        <label htmlFor="handover">{t.protocol.handover}</label>
        <input id="handover" required value={name} onChange={(e) => setName(e.currentTarget.value)} />
      </div>
      <button type="submit" className="button-secondary">{t.protocol.handoverSave}</button>
    </form>
  );
}

function Protest({ p, announce }: Part) {
  const [side, setSide] = useState<Side>("A");
  const [text, setText] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim() || !p.record("PROTEST", { side, text: text.trim() })) return;
        setText("");
        announce(t.protocol.protestDone);
      }}
    >
      <h3>{t.protocol.protest}</h3>
      <div className="field">
        <label htmlFor="protest-side">{t.protocol.protestTeam}</label>
        <select id="protest-side" value={side} onChange={(e) => setSide(e.currentTarget.value as Side)}>
          <option value="A">{p.names.team("A")}</option>
          <option value="B">{p.names.team("B")}</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="protest-text">{t.protocol.protestText}</label>
        <textarea id="protest-text" required rows={3} value={text} onChange={(e) => setText(e.currentTarget.value)} />
      </div>
      <button type="submit" className="button-secondary">{t.protocol.protestSave}</button>
    </form>
  );
}

/** After a protest, an abandoned game or a lost protocol: the lead sets the result. */
function Ruling({ p, announce }: Part) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const x = goals(a);
    const y = goals(b);
    // Both goals or none: a decision can also leave the result as it is.
    if ((a || b) && (x === undefined || y === undefined)) return setBad(true);
    setBad(false);
    if (!(await p.decide("ruling", { text: text.trim(), ...(x !== undefined && y !== undefined ? { a: x, b: y } : {}) }))) return;
    setA("");
    setB("");
    setText("");
    announce(t.protocol.rulingDone);
  }
  return (
    <form onSubmit={(e) => void submit(e)}>
      <p>{t.protocol.rulingHint}</p>
      <div className="inline-form">
        {([["A", a, setA], ["B", b, setB]] as const).map(([side, value, set]) => (
          <div className="field field-narrow" key={side}>
            <label htmlFor={`ruling-${side}`}>{t.schedule.goalsFor(p.names.team(side))}</label>
            <input id={`ruling-${side}`} inputMode="numeric" aria-invalid={bad || undefined} value={value} onChange={(e) => set(e.currentTarget.value)} />
          </div>
        ))}
      </div>
      {bad && <p role="alert" className="error">{t.protocol.rulingBad}</p>}
      <div className="field">
        <label htmlFor="ruling-text">{t.protocol.rulingText}</label>
        <textarea id="ruling-text" required rows={3} value={text} onChange={(e) => setText(e.currentTarget.value)} />
      </div>
      <button type="submit" className="button-secondary">{t.protocol.rulingSave}</button>
    </form>
  );
}
