import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useParams } from "react-router-dom";
import { deadlineNow, gameNumbers, inOrder, otherSide, periodSeconds, playedSeconds, protocolState, type EventDoc, type GameDoc, type Side } from "@tt/shared";
import { useTournament } from "../data/useTournament.ts";
import { sideName } from "../finalText.ts";
import { formatTime } from "../format.ts";
import { t } from "../i18n.ts";
import { openChannel, SILENT_AFTER_MS, type ChannelMessage } from "../protocol/channel.ts";
import { useBarePage, useFullscreen, useNow, useWakeLock } from "../protocol/hooks.ts";
import { clockText, periodName } from "../protocol/text.ts";
import "../protocol/protocol.css";

const THEME_KEY = "tt-display-theme";

/**
 * The board for the referee on a second screen: follows a FIELD, not a game, so it runs all day
 * without being touched. The referee stands opposite the recorder, so left and right are mirrored.
 * Its own light/dark setting: the lighting of the hall decides here, not the taste of a person.
 */
export function RefereePage() {
  const { id = "", field = "1" } = useParams();
  const { info, error, data, loaded } = useTournament(id);
  const now = useNow();
  const { full, toggle } = useFullscreen();
  useBarePage();
  useWakeLock();
  const [dark, setDark] = useState(() => localStorage.getItem(THEME_KEY) !== "light");

  const [handed, setHanded] = useState<{ gameId: string; events: EventDoc[]; at: number }>();
  const onField = (g: GameDoc | undefined) => !!g && String(g.field ?? 1) === field;
  const games = useRef(data.games);
  games.current = data.games;
  useEffect(() => {
    const channel = openChannel();
    if (!channel) return;
    channel.onmessage = (m: MessageEvent<ChannelMessage>) => {
      const d = m.data;
      if (d?.kind !== "events" || d.tournamentId !== id || !onField(games.current.find((g) => g._id === d.gameId))) return;
      setHanded({ gameId: d.gameId, events: d.events, at: Date.now() });
    };
    channel.postMessage({ kind: "ask", tournamentId: id } satisfies ChannelMessage);
    return () => channel.close();
  }, [id, field, loaded]);

  const direct = handed && now - handed.at < SILENT_AFTER_MS ? handed : undefined;
  const { byGame, running, last, next } = useMemo(() => {
    const byGame = new Map<string, EventDoc[]>();
    for (const e of data.events) byGame.set(e.gameId, [...(byGame.get(e.gameId) ?? []), e]);
    const numbers = gameNumbers(data.games);
    const here = data.games.filter(onField).sort((a, b) => numbers.get(a._id)! - numbers.get(b._id)!);
    const state = (g: GameDoc) => protocolState(byGame.get(g._id) ?? [], data.rules, data.confirmations.filter((c) => c.gameId === g._id));
    const states = here.map((g) => ({ g, s: state(g), begun: inOrder(byGame.get(g._id) ?? [])[0]?._id.split(":").pop() ?? "" }));
    return {
      byGame,
      // Two open games on one field: the one begun last is the likely one, and the board says so.
      running: states.filter((x) => x.s.begun && !x.s.ended && !x.s.closed).sort((x, y) => (x.begun < y.begun ? -1 : 1)).map((x) => x.g),
      last: here.filter((g) => data.results.get(g._id) && !data.results.get(g._id)!.live).pop(),
      next: states.find((x) => !x.s.begun && !data.results.has(x.g._id))?.g,
    };
  }, [data, field]);

  useEffect(() => {
    document.title = t.display.title(field);
    return () => {
      document.title = t.appName;
    };
  }, [field]);

  const numbers = gameNumbers(data.games);
  const teamName = (teamId?: string) => data.teams.find((x) => x._id === teamId)?.name ?? "?";
  const game = data.games.find((g) => g._id === direct?.gameId) ?? running[running.length - 1];
  const controls = (
    <div className="board-controls">
      <button
        type="button"
        onClick={() => {
          localStorage.setItem(THEME_KEY, dark ? "light" : "dark");
          setDark(!dark);
        }}
      >
        {dark ? t.display.light : t.display.dark}
      </button>
      <button type="button" onClick={toggle}>{full ? t.protocol.fullscreenOff : t.protocol.fullscreen}</button>
    </div>
  );
  const frame = (status: string, live: boolean, title: string, children: ReactNode) => (
    <div className={`board ${dark ? "board-dark" : "board-light"}`}>
      <div className="board-inner">
        <div className="board-head">
          <h1>{title}</h1>
          <span className={live ? "board-live" : undefined}>{status}</span>
        </div>
        {children}
      </div>
      {controls}
    </div>
  );

  if (error) return <p role="alert" className="error">{error}</p>;
  if (!info || !loaded) return <p>{t.loading}</p>;

  if (!game) {
    const result = last && data.results.get(last._id);
    return frame(t.display.noGame, false, t.display.title(field), (
      <div className="board-wait">
        {last && result && (
          <div>
            <p className="board-label">{t.display.last(numbers.get(last._id)!)}</p>
            <p>
              {sideName(last, "A", data.games, teamName)} <b>{result.a} : {result.b}</b> {sideName(last, "B", data.games, teamName)}
            </p>
          </div>
        )}
        {next ? (
          <div className="board-next">
            <p className="board-label">{t.display.next(numbers.get(next._id)!)}</p>
            <p>
              {sideName(next, "A", data.games, teamName)} – {sideName(next, "B", data.games, teamName)}
            </p>
            {next.start && <p><b>{formatTime(next.start)}</b></p>}
          </div>
        ) : (
          !last && <p>{t.display.nothing}</p>
        )}
      </div>
    ));
  }

  const rules = data.rules;
  const events = direct?.gameId === game._id ? direct.events : (byGame.get(game._id) ?? []);
  const s = protocolState(events, rules, data.confirmations.filter((c) => c.gameId === game._id));
  const left: Side = s.swapped ? "A" : "B";
  const right = otherSide(left);
  const name = (side: Side) => teamName(side === "A" ? game.teamA : game.teamB);
  const total = periodSeconds(s.period, rules);
  const rest = total === undefined ? undefined : total - playedSeconds(s, now);
  const d = deadlineNow(s, now);
  const penalty = d?.kind === "S" || d?.kind === "P";
  const shown = d && (penalty ? rules.showPenalties : rules.showEightSeconds) ? d : undefined;
  const status = s.ended ? "ended" : s.running ? "running" : !s.started ? "notStarted" : s.paused ? "paused" : "stopped";

  const team = (side: Side) => (
    <div className={side === left ? "board-team" : "board-team board-right"}>
      <p className="board-name">{name(side)}</p>
      <p className="board-counts">
        <span>{t.protocol.fouls} <b className={s.fouls[side] >= 3 ? "board-alarm" : undefined}>{s.fouls[side]}</b></span>
        {rules.showTimeouts && <span>{t.protocol.timeouts} <b>{s.timeouts[side]}/{rules.timeoutsPerHalf}</b></span>}
        {/* Only from the third throw on: before that the number means nothing to the referee. */}
        {rules.showThrows && s.throws[side].count >= 3 && <b className={s.throws[side].count > 3 ? "board-alarm" : undefined}>{t.protocol.throwsInRow(s.throws[side].count)}</b>}
      </p>
    </div>
  );
  const half = (side: Side | undefined) => {
    const on = shown && shown.side === side;
    if (!on) return <div className="board-band board-empty" />;
    return (
      <div className={`board-band ${shown.left <= 0 ? "board-band-alarm" : side ? "board-band-on" : "board-band-open"} ${side === right ? "board-right" : ""}`}>
        <b>{shown.left}</b>
        <p>
          {side ? t.display.band[shown.kind](name(side)) : t.display.band.throw("")}
        </p>
      </div>
    );
  };

  return frame(
    t.protocol.status[status],
    s.running,
    `${t.display.title(field)} · ${periodName(s.period)}${running.length > 1 ? ` · ${t.display.twoOpen}` : ""}`,
    <>
      <div className="board-middle">
        {team(left)}
        <div className="board-core">
          {rules.showClock && rest !== undefined && (
            <>
              <p className={rest < 0 ? "board-clock board-alarm" : "board-clock"}>{clockText(rest)}</p>
              <p className="board-label">{rest < 0 ? t.protocol.overhang : t.protocol.timeLeft}</p>
            </>
          )}
          <p className={rules.showClock ? "board-score" : "board-score board-score-big"}>
            {s.goals[left]} : {s.goals[right]}
          </p>
        </div>
        {team(right)}
      </div>
      {(rules.showEightSeconds || rules.showPenalties) && (
        <div className={shown && !shown.side ? "board-bands board-bands-one" : "board-bands"}>
          {shown && !shown.side ? half(undefined) : <>{half(left)}{half(right)}</>}
        </div>
      )}
      {!direct && <p className="board-label">{t.display.noWindow}</p>}
    </>,
  );
}
