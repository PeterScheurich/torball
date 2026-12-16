import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { deviceOf } from "@tt/shared";
import { useAuth } from "../auth.tsx";
import { PageHeading } from "../components/PageHeading.tsx";
import { SyncStatus } from "../components/SyncStatus.tsx";
import { deviceId } from "../data/tournamentDb.ts";
import { formatTime } from "../format.ts";
import { t } from "../i18n.ts";
import { Capture } from "../protocol/Capture.tsx";
import { Log } from "../protocol/Log.tsx";
import { useGameProtocol, type GameProtocol } from "../protocol/useGameProtocol.ts";
import "../protocol/protocol.css";

/** The protocol of one game: start it, record live, correct and finish. */
export function ProtocolPage() {
  const { id = "", gameId = "" } = useParams();
  const p = useGameProtocol(id, gameId);
  const [view, setView] = useState<"capture" | "log">("capture");
  const [accepted, setAccepted] = useState(false);

  // Somebody else writes into this protocol: noticed by an event that another device recorded after
  // the page was opened. Merely reading along elsewhere does not raise it.
  const seen = useRef<Set<string> | undefined>(undefined);
  const [foreign, setForeign] = useState(false);
  const newest = p.events[p.events.length - 1]?._id;
  useEffect(() => {
    if (!p.loaded) return;
    const before = seen.current;
    seen.current = new Set(p.events.map((e) => e._id));
    if (before && p.events.some((e) => !before.has(e._id) && deviceOf(e._id) !== deviceId())) setForeign(true);
  }, [p.loaded, newest, p.events.length]);

  // Escape, then Enter switches between the two views (also while the capture view has the keys).
  const armed = useRef(0);
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, select, textarea, dialog")) return;
      if (e.key === "Escape") armed.current = Date.now();
      else if (e.key === "Enter" && Date.now() - armed.current < 3000) {
        e.preventDefault();
        setView((v) => (v === "capture" ? "log" : "capture"));
        armed.current = 0;
      } else armed.current = 0;
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  if (p.info === null && p.tournamentError) return <p role="alert" className="error">{p.tournamentError}</p>;
  if (!p.info || !p.db || !p.loaded) return <p>{t.loading}</p>;
  if (!p.game) return <p role="alert" className="error">{t.protocol.noGame}</p>;

  const back = `/t/${id}/spielplan`;
  const title = t.protocol.title(p.names.team("A"), p.names.team("B"));
  const live = p.mayWrite && !p.state.closed;
  const openDisplay = () => void window.open(`/t/${id}/anzeige/${p.game?.field ?? 1}`, "tt-display", "popup=yes,width=1280,height=720");

  const frame = (children: ReactNode) => (
    <>
      <p>
        <Link to={back}>{t.protocol.back}</Link>
      </p>
      <PageHeading>{title}</PageHeading>
      {children}
      <SyncStatus state={p.sync} />
    </>
  );

  if (live && !p.state.begun && (!p.game.teamA || !p.game.teamB)) return frame(<p>{t.finals.notYet}</p>);
  if (live && !p.state.begun) return frame(<Start p={p} />);

  const last = p.events[p.events.length - 1];
  const mine = p.events.some((e) => deviceOf(e._id) === deviceId());
  if (live && !mine && !accepted && last) return frame(<TakeOver p={p} last={last.time} back={back} onAccept={() => setAccepted(true)} />);

  if (live && view === "capture") return <Capture p={p} foreign={foreign} onLog={() => setView("log")} onDisplay={openDisplay} />;
  return frame(
    <>
      {live ? (
        <p className="row-actions">
          <button type="button" onClick={() => setView("capture")}>{t.protocol.toCapture}</button>
          <button type="button" className="button-secondary" onClick={openDisplay}>{t.protocol.openDisplay}</button>
        </p>
      ) : (
        !p.mayWrite && <p>{t.protocol.readOnly}</p>
      )}
      <Log p={p} foreign={foreign} />
      {p.state.begun && (
        <p>
          <Link to={`/t/${id}/drucken/spielbericht/${encodeURIComponent(gameId)}`}>{t.print.report}</Link>
        </p>
      )}
    </>,
  );
}

function Start({ p }: { p: GameProtocol }) {
  const { me } = useAuth();
  const [name, setName] = useState(me && !me.helper ? (me.name ?? "") : "");
  function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim()) p.record("START", { name: name.trim(), ...(p.game?.final ? { teams: [p.game.teamA, p.game.teamB] } : {}) });
  }
  return (
    <>
      <GameFacts p={p} />
      <form onSubmit={submit} className="narrow">
        <div className="field">
          <label htmlFor="recorder">{t.protocol.recorderName}</label>
          <input id="recorder" required value={name} onChange={(e) => setName(e.currentTarget.value)} aria-describedby="recorder-hint" />
          <span id="recorder-hint" className="note">{t.protocol.recorderHint}</span>
        </div>
        <button type="submit">{t.protocol.begin}</button>
      </form>
      <details>
        <summary>{t.protocol.keysTitle}</summary>
        <ul className="list">
          {t.protocol.keys.map((k) => (
            <li key={k}>{k}</li>
          ))}
        </ul>
      </details>
      {p.error && <p role="alert" className="error">{p.error}</p>}
    </>
  );
}

/** With two fields, the likely slip is opening the wrong game. So the game itself is shown first. */
function TakeOver({ p, last, back, onAccept }: { p: GameProtocol; last: number; back: string; onAccept: () => void }) {
  const navigate = useNavigate();
  return (
    <>
      <p className="hint-box">{t.protocol.runsAlready(p.state.recorder ?? "?", Math.max(0, Math.round((Date.now() - last) / 60_000)))}</p>
      <p>{t.protocol.checkGame}</p>
      <GameFacts p={p} />
      <div className="row-actions">
        <button type="button" onClick={() => navigate(back)}>{t.protocol.notMyGame}</button>
        <button type="button" className="button-secondary" onClick={onAccept}>{t.protocol.takeOver}</button>
      </div>
    </>
  );
}

function GameFacts({ p }: { p: GameProtocol }) {
  const g = p.game!;
  return (
    <ul className="list">
      {p.number !== undefined && <li>{t.protocol.gameNo(p.number)}</li>}
      <li>{t.protocol.fieldNo(g.field ?? 1)}</li>
      {g.start && <li>{t.protocol.planned(formatTime(g.start))}</li>}
      {p.events.length > 0 && <li>{t.protocol.eventsSoFar(p.effective.length)}</li>}
    </ul>
  );
}
