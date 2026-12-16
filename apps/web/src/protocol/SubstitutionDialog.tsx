import { useEffect, useRef, useState } from "react";
import type { Side } from "@tt/shared";
import { t } from "../i18n.ts";
import type { GameProtocol } from "./useGameProtocol.ts";

/** Who leaves, who comes in. By keyboard it also works without this: E, number out, number in. */
export function SubstitutionDialog({ p, side, onClose, onBook }: { p: GameProtocol; side: Side | null; onClose: () => void; onBook: (out: string, player: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [out, setOut] = useState<string>();
  const [into, setInto] = useState<string>();
  useEffect(() => {
    setOut(undefined);
    setInto(undefined);
    if (side) ref.current?.showModal();
    else ref.current?.close();
  }, [side]);

  const court = side ? p.state.court[side] : [];
  const bench = side ? p.squad(side).map((x) => x._id).filter((id) => !court.includes(id)) : [];
  const group = (label: string, ids: string[], value: string | undefined, set: (id: string) => void) => (
    <fieldset>
      <legend>{label}</legend>
      <div className="lineup-players">
        {ids.map((id) => (
          <button key={id} type="button" className="button-secondary" aria-pressed={value === id} onClick={() => set(id)}>
            {value === id && <span aria-hidden="true">✓ </span>}
            {p.names.player(id)}
          </button>
        ))}
        {ids.length === 0 && <p>{t.protocol.nobody}</p>}
      </div>
    </fieldset>
  );
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="substitution-heading">
      {side && (
        <>
          <h2 id="substitution-heading">{t.protocol.substitutionFor(p.names.team(side))}</h2>
          {group(t.protocol.out, court, out, setOut)}
          {group(t.protocol.into, bench, into, setInto)}
          <div className="dialog-actions">
            <button type="button" disabled={!out || !into} onClick={() => onBook(out!, into!)}>{t.protocol.substitutionBook}</button>
            <button type="button" className="button-secondary" onClick={onClose}>{t.wizard.cancel}</button>
          </div>
        </>
      )}
    </dialog>
  );
}
