import { useEffect, useMemo, useRef, useState } from "react";
import {
  can,
  effectiveEvents,
  eventId,
  gameNumbers,
  inOrder,
  lastUndoable,
  playedSeconds,
  protocolState,
  type ConfirmationDoc,
  type EventDoc,
  type EventType,
  type PlayerDoc,
  type Side,
} from "@tt/shared";
import { sideName } from "../finalText.ts";
import { isReadOnlyHere } from "../api.ts";
import { useSyncState, useTournament } from "../data/useTournament.ts";
import { t } from "../i18n.ts";
import { HEARTBEAT_MS, openChannel, type ChannelMessage } from "./channel.ts";
import { playerName, type Names } from "./text.ts";

type Fields = Partial<Omit<EventDoc, "_id" | "_rev" | "docType" | "tournamentId" | "gameId" | "type">>;

/** One game's protocol: its events, the state calculated from them, and the ways to add an event. */
export function useGameProtocol(tournamentId: string, gameId: string) {
  const tournament = useTournament(tournamentId);
  const { info, db, data } = tournament;
  const sync = useSyncState(db);
  const [error, setError] = useState<string | null>(null);

  // What was just recorded here counts at once, before it comes back from the local database. Two
  // quick key presses would otherwise both work on the old state (undo twice = the same event).
  const own = useRef(new Map<string, EventDoc>());
  const [, setOwnVersion] = useState(0);
  const stored = data.events;
  const merge = () => {
    const ofGame = stored.filter((e) => e.gameId === gameId);
    const known = new Set(ofGame.map((e) => e._id));
    for (const id of own.current.keys()) if (known.has(id)) own.current.delete(id);
    return inOrder([...ofGame, ...own.current.values()]);
  };
  const events = merge();
  const confirmations = useMemo(() => data.confirmations.filter((c) => c.gameId === gameId), [data.confirmations, gameId]);
  const state = protocolState(events, data.rules, confirmations);

  const eventsNow = useRef(events);
  eventsNow.current = events;
  /** The state including everything recorded in this very moment. */
  const now = () => protocolState(eventsNow.current, data.rules, confirmations);

  const game = data.games.find((g) => g._id === gameId);
  const number = gameNumbers(data.games).get(gameId);
  const teamId = (side: Side) => (side === "A" ? game?.teamA : game?.teamB);
  const squad = (side: Side): PlayerDoc[] => data.players.filter((p) => p.teamId === teamId(side));
  const names: Names = {
    team: (side) => (game ? sideName(game, side, data.games, (id) => data.teams.find((x) => x._id === id)?.name ?? "?") : "?"),
    player: (id) => playerName(data.players, id),
  };

  const roles = info && !isReadOnlyHere(info) && !data.tournament?.closedAt ? [info.role] : [];
  const mayWrite = can(roles, "event", "create");
  const isLead = can(roles, "confirmation", "create");

  function record(type: EventType, fields: Fields = {}): EventDoc | undefined {
    if (!db || !mayWrite) return undefined;
    const time = Date.now();
    const doc: EventDoc = {
      _id: eventId(gameId, db.clock.tick()),
      docType: "event",
      tournamentId,
      gameId,
      type,
      time,
      clock: Math.round(playedSeconds(now(), time) * 10) / 10,
      ...fields,
    };
    own.current.set(doc._id, doc);
    eventsNow.current = [...eventsNow.current, doc];
    setOwnVersion((v) => v + 1);
    db.save(doc).then(
      () => setError(null),
      () => {
        own.current.delete(doc._id);
        setOwnVersion((v) => v + 1);
        setError(t.protocol.notSaved);
      },
    );
    return doc;
  }

  /** Goals attached to a throw go with it: there is no goal without a throw. */
  const goalOf = (e: EventDoc) => effectiveEvents(eventsNow.current).find((g) => g.type === "G" && g.throwId === e._id);

  function strike(e: EventDoc) {
    const goal = goalOf(e);
    record("UNDO", { corrects: e._id });
    if (goal) record("UNDO", { corrects: goal._id });
  }

  /** Takes back the newest event; a stop that was recorded by itself goes together with its cause. */
  function undoLast(): EventDoc | undefined {
    const last = lastUndoable(eventsNow.current);
    if (!last) return undefined;
    record("UNDO", { corrects: last._id });
    const cause = last.cause ? effectiveEvents(eventsNow.current).find((e) => e._id === last.cause) : undefined;
    if (!cause) return last;
    record("UNDO", { corrects: cause._id });
    return cause;
  }

  /** Lets a struck event count again. */
  function restore(e: EventDoc) {
    const struckBy = [...eventsNow.current].reverse().find((x) => x.type === "UNDO" && x.corrects === e._id);
    if (struckBy) record("UNDO", { corrects: struckBy._id });
  }

  /** The same event with another player, at its old place and time. A throw and its goal change together. */
  function changePlayer(e: EventDoc, player: string) {
    const thrown = e.throwId && effectiveEvents(eventsNow.current).find((x) => x._id === e.throwId);
    if (thrown) return changePlayer(thrown, player);
    const again = (x: EventDoc, more: Fields = {}) => {
      const { _id, _rev: _r, docType: _d, tournamentId: _t, gameId: _g, type, ...fields } = x;
      return record(type, { ...fields, player, corrects: _id, ...more });
    };
    const goal = goalOf(e);
    const fixed = again(e);
    if (goal && fixed) again(goal, { throwId: fixed._id });
  }

  async function decide(kind: ConfirmationDoc["kind"], fields: Partial<Pick<ConfirmationDoc, "name" | "text" | "a" | "b">> = {}): Promise<boolean> {
    if (!db || !isLead) return false;
    const stamp = db.clock.tick();
    try {
      await db.save<ConfirmationDoc>({ _id: `confirmation:${gameId}:${stamp}`, docType: "confirmation", tournamentId, gameId, kind, time: Date.now(), ...fields });
      setError(null);
      return true;
    } catch {
      setError(t.protocol.notSaved);
      return false;
    }
  }

  // Hand the events to a referee display on this device. Only from where the game is recorded.
  const channel = useRef<BroadcastChannel | undefined>(undefined);
  const send = useRef<() => void>(() => {});
  send.current = () => {
    if (mayWrite && events.length) channel.current?.postMessage({ kind: "events", tournamentId, gameId, events } satisfies ChannelMessage);
  };
  useEffect(() => {
    const c = openChannel();
    if (!c) return;
    channel.current = c;
    c.onmessage = (m: MessageEvent<ChannelMessage>) => {
      if (m.data?.kind === "ask" && m.data.tournamentId === tournamentId) send.current();
    };
    const timer = window.setInterval(() => send.current(), HEARTBEAT_MS);
    return () => {
      window.clearInterval(timer);
      channel.current = undefined;
      c.close();
    };
  }, [tournamentId]);
  const newest = events[events.length - 1]?._id;
  useEffect(() => send.current(), [newest, events.length]);

  return { ...tournament, tournamentError: tournament.error, sync, error, game, number, effective: effectiveEvents(events), teamId, squad, names, events, state, now, mayWrite, isLead, record, strike, restore, undoLast, changePlayer, decide };
}

export type GameProtocol = ReturnType<typeof useGameProtocol>;
