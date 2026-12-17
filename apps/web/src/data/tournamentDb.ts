// The tournament on this device: a PouchDB (IndexedDB) copy, kept in sync with the server by live
// replication. Everything the UI shows comes from the local copy, so it works without a connection.
//
// Lessons from the prototype built in here:
//  - PouchDB reports "paused, no error" also while OFFLINE. So the sync state is not taken from that
//    event: the app keeps its own list of written-but-not-yet-pushed changes (the outbox) and shows it.
//  - With the tournament open in two tabs, either tab may push a change; the one that wrote it then
//    never hears about it. So what is left in the outbox is checked with the server itself, otherwise
//    the display would claim forever that something is missing there.
//  - A change the server rejects stays on the device. It is shown as rejected, never silently lost.
import PouchDB from "pouchdb-browser";
import { createClock, type Clock, newId } from "@tt/shared";

export interface SyncState {
  online: boolean;
  /** The session ended (expired, or the helper link was replaced): nothing is sent until signed in again. */
  signedOut: boolean;
  pending: number;
  rejected: { id: string; reason: string }[];
}

type Listener = () => void;

export interface TournamentDb {
  local: any;
  clock: Clock;
  /** Done once this device has had a complete copy: half a copy would hide modules, areas and games. */
  ready: Promise<void>;
  /** Writes a document locally and remembers it until the server has it. */
  save<T extends { _id: string; _rev?: string }>(doc: T): Promise<T>;
  sync(): SyncState;
  onChange(fn: Listener): () => void;
  close(): void;
}

/** This device, as it appears in the ids of its events. */
export function deviceId(): string {
  let id = localStorage.getItem("tt-device");
  if (!id) {
    id = newId().replaceAll("-", "").slice(0, 12);
    localStorage.setItem("tt-device", id);
  }
  return id;
}

/** A change the server refused, as PouchDB reports it. */
type Refusal = { id?: string; message?: string; reason?: string };

export function openTournamentDb(tournamentId: string, dbName: string, role?: string): TournamentDb {
  const local = new PouchDB(`tt-${tournamentId}`);
  const listeners = new Set<Listener>();
  const notify = () => listeners.forEach((l) => l());
  // The connection state comes from the requests themselves: PouchDB's own events do not say
  // "offline" reliably (with retry it just waits, without any event).
  const setOnline = (value: boolean) => {
    if (state.online !== value) {
      state.online = value;
      notify();
    }
  };
  const remote = new PouchDB(`${location.origin}/db/${dbName}`, {
    skip_setup: true,
    fetch: async (url: string | Request, opts?: RequestInit) => {
      try {
        const r = await PouchDB.fetch(url, opts);
        setOnline(![502, 503, 504].includes(r.status));
        if (r.status === 401 && !state.signedOut) {
          state.signedOut = true;
          notify();
        }
        return r;
      } catch (err) {
        setOnline(false);
        throw err;
      }
    },
  });
  const clock = createClock(deviceId());
  const state: SyncState = { online: navigator.onLine, signedOut: false, pending: 0, rejected: [] };
  const outboxKey = `tt-outbox-${tournamentId}`;
  const outbox = new Map<string, string>(JSON.parse(localStorage.getItem(outboxKey) ?? "[]"));
  state.pending = outbox.size;
  const persist = () => {
    localStorage.setItem(outboxKey, JSON.stringify([...outbox]));
    state.pending = outbox.size;
    notify();
  };

  const handle = local
    .sync(remote, { live: true, retry: true, back_off_function: (d: number) => Math.min(Math.max(d * 2, 1000), 15000) })
    .on("change", (info: { direction: string; change: { docs: { _id: string; _rev: string }[] } }) => {
      if (info.direction === "push") {
        for (const d of info.change.docs) if (outbox.get(d._id) === d._rev) outbox.delete(d._id);
        persist();
      }
      notify();
    })
    .on("denied", (denied: Refusal | { direction?: string; doc?: Refusal }) => {
      // sync() hands the refusal over wrapped ({ direction, doc }), replicate() as it is: without
      // unwrapping, the id and reason were lost and a refused change stayed "not yet on the server".
      const err: Refusal = "doc" in denied && denied.doc ? denied.doc : (denied as Refusal);
      const id = err.id ?? "?";
      outbox.delete(id);
      state.rejected = [...state.rejected.filter((r) => r.id !== id), { id, reason: err.reason ?? err.message ?? "" }];
      persist();
    })
    .on("error", () => setOnline(false));

  const copiedKey = `tt-copied-${tournamentId}`;
  async function firstCopy() {
    if (localStorage.getItem(copiedKey)) return;
    try {
      await local.replicate.from(remote, { retry: true });
      localStorage.setItem(copiedKey, "1");
    } catch {
      /* not allowed (any more): the page shows what is here and says why */
    }
  }

  /** Asks the server which of the waiting revisions it already has, and drops those. */
  let checking = false;
  async function checkOutbox() {
    if (checking || outbox.size === 0 || !state.online) return;
    checking = true;
    try {
      const asked = [...outbox];
      const missing: Record<string, unknown> = await remote.revsDiff(Object.fromEntries(asked.map(([id, rev]) => [id, [rev]])));
      let changed = false;
      for (const [id, rev] of asked) {
        // Changed again in the meantime: the newer revision is still waiting.
        if (!(id in missing) && outbox.get(id) === rev) changed = outbox.delete(id) || changed;
      }
      if (changed) persist();
    } catch {
      /* no connection: the next round tries again */
    } finally {
      checking = false;
    }
  }
  const checkTimer = window.setInterval(() => void checkOutbox(), 2000);

  const goOffline = () => setOnline(false);
  window.addEventListener("offline", goOffline);

  // Events of other devices move the clock forward, so what is recorded here next sorts after them.
  const observe = (id: string) => {
    if (id.startsWith("event:") || id.startsWith("confirmation:")) clock.observe(id.split(":").pop() ?? "");
  };
  const changes = local.changes({ since: "now", live: true }).on("change", (c: { id: string }) => {
    observe(c.id);
    notify();
  });

  // Ordering events needs the clock to have seen what is already there.
  void local.allDocs({ startkey: "event:", endkey: "event:￰" }).then((r: { rows: { id: string }[] }) => {
    for (const row of r.rows) observe(row.id);
  });

  async function save<T extends { _id: string; _rev?: string }>(doc: T) {
    const r = await local.put(doc);
    outbox.set(doc._id, r.rev);
    persist();
    return { ...doc, _rev: r.rev };
  }

  /**
   * Only the lead gets the classification of players (health data, the server takes it out for every
   * other role). A copy made under another role has the same revisions without the field, so
   * replication brings nothing new once the person becomes lead - and editing a player would lose
   * the classification. The lead's device therefore puts back what the server holds for the same
   * revision. Without a connection this waits for the next time.
   */
  async function catchUpAsLead() {
    if (role !== "lead") return;
    try {
      const range = { include_docs: true, startkey: "player:", endkey: "player:\uffff" };
      type Rows = { rows: { id: string; doc?: { _id: string; _rev: string; classification?: string } }[] };
      const [mine, theirs]: Rows[] = await Promise.all([local.allDocs(range), remote.allDocs(range)]);
      const server = new Map(theirs.rows.map((r) => [r.id, r.doc]));
      for (const { id, doc } of mine.rows) {
        const there = server.get(id);
        if (doc && there && doc._rev === there._rev && there.classification !== undefined && doc.classification === undefined)
          await save({ ...doc, classification: there.classification });
      }
    } catch {
      /* offline: next time */
    }
  }

  return {
    local,
    clock,
    ready: firstCopy().then(catchUpAsLead),
    save,
    sync: () => state,
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    close() {
      handle.cancel();
      changes.cancel();
      window.clearInterval(checkTimer);
      window.removeEventListener("offline", goOffline);
      listeners.clear();
    },
  };
}
