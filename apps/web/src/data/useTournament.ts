import { useEffect, useState, useSyncExternalStore } from "react";
import { begunGames, DEFAULT_MODE, gameResults, ids, inTeamOrder, resolveGames, withDefaults, type Competition, type ModeSettings, type TieOrder, type ConfirmationDoc, type Delays, type GameResult, type ModuleSettings, type EventDoc, type GameDoc, type PlayerDoc, type PublicSettings, type RefereeDoc, type ResultDoc, type Rules, type SettingDoc, type TeamDoc, type TournamentDoc } from "@tt/shared";
import { api, type TournamentInfo } from "../api.ts";
import { openTournamentDb, type SyncState, type TournamentDb } from "./tournamentDb.ts";

export interface TournamentData {
  tournament?: TournamentDoc;
  teams: TeamDoc[];
  referees: RefereeDoc[];
  players: PlayerDoc[];
  /** Final games carry the teams that are known so far ("" = open). */
  games: GameDoc[];
  /** Played final games whose teams no longer fit the standings. */
  conflicts: Set<string>;
  /** Results by game id, from the protocol or as entered. */
  results: Map<string, GameResult>;
  /** Only the results entered by hand, by game id. */
  entered: Map<string, ResultDoc>;
  /** Other results for the same game: two devices entered one without knowing of each other. */
  disputed: Map<string, ResultDoc[]>;
  /** Games with a result or a protocol, see begunGames(). */
  begun: Set<string>;
  confirmations: ConfirmationDoc[];
  events: EventDoc[];
  rules: Rules;
  rulesDoc?: SettingDoc<Partial<Rules>>;
  /** Extra minutes before time slots (breaks, delays). */
  delays: Delays;
  delaysDoc?: SettingDoc<Delays>;
  modules: ModuleSettings;
  modulesDoc?: SettingDoc<ModuleSettings>;
  /** Groups and final games. */
  mode?: ModeSettings;
  modeDoc?: SettingDoc<ModeSettings>;
  /** Number of tables. */
  groups: number;
  /** Places decided by the lead after a tie. */
  order: TieOrder;
  orderDoc?: SettingDoc<TieOrder>;
  /** This is matchday 2 or later: the results of the earlier ones. */
  competition?: Competition;
  competitionDoc?: SettingDoc<Competition>;
  /** What the public page shows. */
  publicDoc?: SettingDoc<PublicSettings>;
}

const empty = (): TournamentData => ({ teams: [], referees: [], players: [], games: [], results: new Map(), entered: new Map(), disputed: new Map(), begun: new Set(), confirmations: [], events: [], rules: withDefaults(undefined), delays: {}, modules: {}, conflicts: new Set(), groups: 1, order: {} });
const EMPTY = empty();

async function readAll(db: TournamentDb): Promise<TournamentData> {
  const r = await db.local.allDocs({ include_docs: true, conflicts: true });
  const data = empty();
  for (const row of r.rows as { doc: { _id: string; docType?: string; _conflicts?: string[] } }[]) {
    const { _conflicts: others, ...d } = row.doc;
    if (d.docType === "tournament") data.tournament = d as TournamentDoc;
    else if (d.docType === "team") data.teams.push(d as TeamDoc);
    else if (d.docType === "player") data.players.push(d as PlayerDoc);
    else if (d.docType === "referee") data.referees.push(d as RefereeDoc);
    else if (d.docType === "game") data.games.push(d as GameDoc);
    else if (d.docType === "result") {
      const r = d as ResultDoc;
      data.entered.set(r.gameId, r);
      const list: ResultDoc[] = await Promise.all((others ?? []).map((rev) => db.local.get(d._id, { rev })));
      const different = list.filter((o) => o.a !== r.a || o.b !== r.b || o.noShow !== r.noShow);
      if (different.length) data.disputed.set(r.gameId, different);
    }
    else if (d.docType === "confirmation") data.confirmations.push(d as ConfirmationDoc);
    else if (d.docType === "event") data.events.push(d as EventDoc);
    else if (d._id === "setting:rules") data.rulesDoc = d as SettingDoc<Partial<Rules>>;
    else if (d._id === ids.schedule) data.delaysDoc = d as SettingDoc<Delays>;
    else if (d._id === ids.public) data.publicDoc = d as SettingDoc<PublicSettings>;
    else if (d._id === ids.competition) {
      data.competitionDoc = d as SettingDoc<Competition>;
      data.competition = data.competitionDoc.value;
    } else if (d._id === ids.mode) data.modeDoc = d as SettingDoc<ModeSettings>;
    else if (d._id === ids.order) data.orderDoc = d as SettingDoc<TieOrder>;
    else if (d._id === ids.modules) data.modulesDoc = d as SettingDoc<ModuleSettings>;
  }
  data.rules = withDefaults(data.rulesDoc?.value);
  data.delays = data.delaysDoc?.value ?? {};
  data.modules = data.modulesDoc?.value ?? {};
  data.results = gameResults({ ...data, entered: data.entered.values() });
  data.begun = begunGames(data.results, data.events);
  data.mode = { ...DEFAULT_MODE, ...data.modeDoc?.value };
  data.groups = data.mode.groups;
  data.order = data.orderDoc?.value ?? {};
  Object.assign(data, resolveGames({ ...data, entered: data.entered.values() }));
  data.players.sort((a, b) => (a.number ?? 99) - (b.number ?? 99) || a.lastName.localeCompare(b.lastName));
  data.referees.sort((a, b) => a.lastName.localeCompare(b.lastName));
  data.teams = inTeamOrder(data.teams);
  return data;
}

/**
 * Info about the tournament (from the server, remembered for offline use) plus its live local data.
 */
export function useTournament(id: string) {
  const [info, setInfo] = useState<TournamentInfo | null>(() => {
    const cached = localStorage.getItem(`tt-info-${id}`);
    return cached ? (JSON.parse(cached) as TournamentInfo) : null;
  });
  const [error, setError] = useState<string | null>(null);
  const [db, setDb] = useState<TournamentDb | null>(null);
  const [data, setData] = useState<TournamentData>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api<TournamentInfo>("GET", `/tournaments/${id}`)
      .then((i) => {
        if (cancelled) return;
        localStorage.setItem(`tt-info-${id}`, JSON.stringify(i));
        setInfo(i);
      })
      .catch((e: Error & { status?: number }) => {
        // Offline with a remembered tournament: keep working with the local copy.
        if (!cancelled && (e.status === 404 || e.status === 401)) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [id, version]);

  const infoId = info?.id;
  const infoDb = info?.db;
  const infoRole = info?.role;
  useEffect(() => {
    if (!infoId || !infoDb) return;
    const opened = openTournamentDb(infoId, infoDb, infoRole);
    setDb(opened);
    let alive = true;
    // One change is reported several times (written, pushed, ...). Reads run one after the other and
    // reports in between lead to a single further read, so an older read never overwrites a newer one.
    let reading = false;
    let again = false;
    const refresh = async () => {
      again = true;
      if (reading) return;
      reading = true;
      while (again && alive) {
        again = false;
        const d = await readAll(opened).catch(() => null);
        if (!alive || !d) break;
        setData(d);
        setLoaded(true);
      }
      reading = false;
    };
    let off = () => {};
    void opened.ready.then(() => {
      if (!alive) return;
      off = opened.onChange(() => void refresh());
      void refresh();
    });
    return () => {
      alive = false;
      off();
      opened.close();
    };
  }, [infoId, infoDb, infoRole]);

  /** Fetch the info again (lock state may have changed on the server). */
  const reloadInfo = () => setVersion((v) => v + 1);
  return { info, error, db, data, loaded, reloadInfo };
}

const OFFLINE: SyncState = { online: false, signedOut: false, pending: 0, rejected: [] };

export function useSyncState(db: TournamentDb | null): SyncState {
  return useSyncExternalStore(
    (fn) => (db ? db.onChange(fn) : () => {}),
    () => (db ? snapshot(db.sync()) : OFFLINE),
  );
}

// useSyncExternalStore needs a stable snapshot: same values -> same object.
let last: SyncState = OFFLINE;
function snapshot(s: SyncState): SyncState {
  if (last.online === s.online && last.signedOut === s.signedOut && last.pending === s.pending && last.rejected.length === s.rejected.length) return last;
  last = { ...s, rejected: [...s.rejected] };
  return last;
}
