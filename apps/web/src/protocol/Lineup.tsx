import { useState } from "react";
import type { Side } from "@tt/shared";
import { t } from "../i18n.ts";
import type { GameProtocol } from "./useGameProtocol.ts";

/** Choose the three players on court for each team. Later substitutions carry the line-up on. */
export function Lineup({ p, sides, onSaved, onClose }: { p: GameProtocol; sides: Side[]; onSaved: (text: string) => void; onClose?: () => void }) {
  const [chosen, setChosen] = useState<Partial<Record<Side, string[]>>>({});
  return (
    <section className="lineup" aria-labelledby="lineup-heading">
      <h2 id="lineup-heading">{t.protocol.lineup}</h2>
      <p>{t.protocol.lineupHint}</p>
      <div className="lineup-teams">
        {sides.map((side) => {
          const squad = p.squad(side);
          if (!squad.length) return <p key={side}>{t.protocol.noSquad(p.names.team(side))}</p>;
          const on = chosen[side] ?? p.state.court[side];
          const same = on.length === p.state.court[side].length && on.every((id) => p.state.court[side].includes(id));
          return (
            <fieldset key={side}>
              <legend>{p.names.team(side)}</legend>
              <div className="lineup-players">
                {squad.map((player) => {
                  const is = on.includes(player._id);
                  return (
                    <button
                      key={player._id}
                      type="button"
                      className="button-secondary"
                      aria-pressed={is}
                      aria-disabled={!is && on.length >= 3}
                      onClick={() => (is || on.length < 3) && setChosen({ ...chosen, [side]: is ? on.filter((id) => id !== player._id) : [...on, player._id] })}
                    >
                      {is && <span aria-hidden="true">✓ </span>}
                      {p.names.player(player._id)}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={on.length !== 3 || same}
                onClick={() => {
                  if (!p.record("LINEUP", { side, players: on })) return;
                  setChosen({ ...chosen, [side]: undefined });
                  onSaved(t.protocol.lineupSaved(p.names.team(side)));
                }}
              >
                {t.protocol.lineupSave(on.length)}
              </button>
            </fieldset>
          );
        })}
      </div>
      {onClose && (
        <button type="button" className="button-secondary small" onClick={onClose}>{t.protocol.close}</button>
      )}
    </section>
  );
}
