// Hall servers: a tournament planned on the central (internet) server is played in a hall with a
// local server, because the hall's internet is missing or unreliable.
//
// Both sides run this same program:
//  - CENTRAL side: a person creates a one-time pairing code; a hall server redeems it for a durable
//    token. With it the hall server may CHECK OUT a tournament whose lead the person is. While it is
//    checked out, the central database is locked: only the hall server writes (decided in the
//    prototype, test 05). It replicates through the normal /db proxy with its token.
//  - HALL side: the admin links the hall server with the code, picks a tournament, and the server
//    keeps a live two-way replication running while there is a connection. Giving it back pushes
//    the last changes, unlocks the central database and makes the hall copy read-only.
//
// What crosses the link is checked like any input: the central database's validation applies to the
// hall server too (structure, tournament id, allowed types), only the per-person roles are left to
// the hall, which checks its own users with the same table.
import { masterForHall, takeMaster } from "./masterData.ts";
import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { isTournamentId, tournamentDbName, type Role } from "@tt/shared";
import type { Config } from "./config.ts";
import type { Couch } from "./couch.ts";
import { HttpError } from "./errors.ts";
import { sha256, type InstanceDoc, type LinkDoc, type PairingDoc, type Store, type TournamentIndexDoc, type UserDoc } from "./store.ts";
import { createTournamentDb, setSecurity } from "./tournamentDb.ts";
import { createSyncManager } from "./hallSync.ts";

const SENSITIVE = { rateLimit: { max: 20, timeWindow: "10 minutes" } };
const PAIRING_MS = 15 * 60 * 1000;
// No 0/O/1/I/L: the code is read off one screen and typed into another.
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function newCode() {
  const bytes = randomBytes(12);
  let s = "";
  for (const b of bytes) s += CODE_CHARS[b % CODE_CHARS.length];
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}
const normCode = (c: string) => c.replace(/[-\s]/g, "").toUpperCase();

/** The hall server behind a request, if it sent a valid bearer token. */
export async function instanceFromRequest(store: Store, req: FastifyRequest): Promise<InstanceDoc | null> {
  const h = req.headers.authorization;
  if (!h?.startsWith("Bearer ")) return null;
  const inst = await store.get<InstanceDoc>(`instance:${sha256(h.slice(7).trim())}`);
  if (!inst || inst.docType !== "instance") throw new HttpError(401, "Unknown hall server");
  return inst;
}

interface Ctx {
  cfg: Config;
  couch: Couch;
  store: Store;
  requireUser(req: FastifyRequest): Promise<UserDoc>;
  roleIn(user: UserDoc, tournamentId: string): Promise<Role | null>;
  confirmPassword(me: UserDoc, password: unknown): Promise<void>;
}

export function registerHall(app: FastifyInstance, ctx: Ctx) {
  const { cfg, couch, store, requireUser, roleIn, confirmPassword } = ctx;
  const sync = createSyncManager(cfg, app.log);
  app.addHook("onClose", async () => sync.stopAll());

  // =================== CENTRAL side ===================

  // Creating a pairing code needs the password again: whoever holds the code can take the person's
  // tournaments into a hall.
  app.post("/api/instances/pairing", { config: SENSITIVE }, async (req) => {
    const user = await requireUser(req);
    // Counted like every confirmation: guessing the password here must not cost nothing.
    await confirmPassword(user, (req.body as { password?: unknown } | undefined)?.password);
    const code = newCode();
    const expiresAt = new Date(Date.now() + PAIRING_MS).toISOString();
    await store.put<PairingDoc>({ _id: `pairing:${sha256(normCode(code))}`, docType: "pairing", ownerId: user._id, expiresAt });
    return { code, expiresAt };
  });

  app.post("/api/instances/redeem", { config: SENSITIVE }, async (req) => {
    const b = (req.body ?? {}) as { code?: string; name?: string };
    const pairing = await store.get<PairingDoc>(`pairing:${sha256(normCode(String(b.code ?? "")))}`);
    if (!pairing || pairing.docType !== "pairing" || pairing.expiresAt < new Date().toISOString()) {
      throw new HttpError(404, "Pairing code is wrong or expired");
    }
    const owner = await store.get<UserDoc>(pairing.ownerId);
    if (!owner || owner.locked) throw new HttpError(404, "Pairing code is wrong or expired");
    // Checked before the code is used up: after removing a hall server the same code still works.
    const max = cfg.limits.hallsPerAccount;
    if ((await store.findAll<InstanceDoc>({ docType: "instance", ownerId: owner._id })).length >= max) {
      throw new HttpError(409, "Your account has as many hall servers as it may have. Remove one you no longer use");
    }
    await store.remove(pairing._id, pairing._rev!); // one-time
    const token = randomBytes(32).toString("base64url");
    const hash = sha256(token);
    const name = String(b.name ?? "").trim().slice(0, 80) || "Hallen-Server";
    await store.put<InstanceDoc>({
      _id: `instance:${hash}`,
      docType: "instance",
      name,
      ownerId: owner._id,
      couchName: `instance_${hash.slice(0, 24)}`,
      createdAt: new Date().toISOString(),
    });
    return { token, instanceName: name, ownerName: owner.name };
  });

  /** The person's linked hall servers (to see and remove them). */
  app.get("/api/instances", async (req) => {
    const user = await requireUser(req);
    const mine = await store.findAll<InstanceDoc>({ docType: "instance", ownerId: user._id });
    return mine.map((i) => ({ id: i._id.slice("instance:".length, "instance:".length + 12), name: i.name, createdAt: i.createdAt }));
  });

  app.delete("/api/instances/:id", async (req) => {
    const user = await requireUser(req);
    const { id } = req.params as { id: string };
    const inst = (await store.findAll<InstanceDoc>({ docType: "instance", ownerId: user._id })).find((i) =>
      i._id.startsWith(`instance:${id}`),
    );
    if (!inst || id.length < 12) throw new HttpError(404, "Not found");
    const holding = await store.findAll<TournamentIndexDoc>({ docType: "tindex", "checkout.instanceId": inst._id });
    if (holding.length) throw new HttpError(409, "This hall server still holds a tournament");
    await store.remove(inst._id, inst._rev!);
    return { ok: true };
  });

  async function requireInstance(req: FastifyRequest) {
    const inst = await instanceFromRequest(store, req);
    if (!inst) throw new HttpError(401, "Hall server token missing");
    const owner = await store.get<UserDoc>(inst.ownerId);
    if (!owner || owner.locked) throw new HttpError(403, "The linked account is locked");
    return { inst, owner };
  }

  /** Tournaments the hall server may take: those its owner leads. */
  app.get("/api/instance/tournaments", async (req) => {
    const { inst, owner } = await requireInstance(req);
    const all = await store.findAll<TournamentIndexDoc>({ docType: "tindex" });
    const out = [];
    for (const t of all) {
      if ((await roleIn(owner, t.tournamentId)) !== "lead") continue;
      out.push({
        id: t.tournamentId,
        name: t.name,
        date: t.date,
        checkedOutTo: t.checkout ? (t.checkout.instanceId === inst._id ? "this" : t.checkout.instanceName) : null,
      });
    }
    return out;
  });

  app.post("/api/instance/checkout/:id", async (req) => {
    const { inst, owner } = await requireInstance(req);
    const { id } = req.params as { id: string };
    if ((await roleIn(owner, id)) !== "lead") throw new HttpError(404, "Tournament not found");
    const index = (await store.tournamentIndex(id))!;
    if (index.checkout && index.checkout.instanceId !== inst._id) {
      throw new HttpError(409, "The tournament is already in another hall");
    }
    // Lock first, then record: a crash in between leaves a locked database, which the lead can
    // release - never an unlocked one that two places write to.
    await setSecurity(couch, cfg.dbPrefix, id, { locked: true, checkedOutBy: inst.couchName });
    if (!index.checkout) {
      await store.put<TournamentIndexDoc>({
        ...index,
        checkout: { instanceId: inst._id, instanceName: inst.name, since: new Date().toISOString(), by: owner._id },
      });
    }
    return { id, name: index.name, date: index.date, db: tournamentDbName(cfg.dbPrefix, id), master: await masterForHall(store) };
  });

  app.post("/api/instance/release/:id", async (req) => {
    const { inst } = await requireInstance(req);
    const { id } = req.params as { id: string };
    const index = isTournamentId(id) ? await store.tournamentIndex(id) : null;
    if (!index || index.checkout?.instanceId !== inst._id) throw new HttpError(404, "Not held by this hall server");
    await unlockCentral(index);
    return { ok: true };
  });

  /** Emergency exit for the lead: the hall computer broke. The last replicated state counts. */
  app.delete("/api/tournaments/:id/checkout", async (req) => {
    const user = await requireUser(req);
    const { id } = req.params as { id: string };
    const role = await roleIn(user, id);
    if (!role) throw new HttpError(404, "Tournament not found");
    if (role !== "lead") throw new HttpError(403, "Only the tournament lead can do this");
    const index = (await store.tournamentIndex(id))!;
    // Also without a recorded checkout: a crash between locking and recording leaves only the lock.
    await unlockCentral(index);
    return { ok: true };
  });

  async function unlockCentral(index: TournamentIndexDoc) {
    await setSecurity(couch, cfg.dbPrefix, index.tournamentId, { locked: false });
    if (!index.checkout) return;
    const { checkout: _gone, ...rest } = index;
    await store.put<TournamentIndexDoc>(rest);
  }

  // =================== HALL side ===================

  async function requireAdmin(req: FastifyRequest) {
    const user = await requireUser(req);
    if (user.globalRole !== "admin") throw new HttpError(403, "Only an administrator links this server");
    return user;
  }
  const getLink = () => store.get<LinkDoc>("link:central");

  async function central<T>(link: Pick<LinkDoc, "serverUrl" | "token">, method: string, path: string, body?: unknown): Promise<T> {
    let r: Response;
    try {
      r = await fetch(`${link.serverUrl}/api${path}`, {
        method,
        headers: { authorization: `Bearer ${link.token}`, ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new HttpError(503, "The central server is not reachable");
    }
    const json = (await r.json().catch(() => ({}))) as T & { error?: string };
    if (!r.ok) throw new HttpError(r.status === 401 ? 409 : r.status, json.error ?? `Central server: HTTP ${r.status}`);
    return json;
  }

  app.get("/api/link", async (req) => {
    await requireAdmin(req);
    const link = await getLink();
    return link ? { serverUrl: link.serverUrl, instanceName: link.instanceName, ownerName: link.ownerName, linkedAt: link.linkedAt } : null;
  });

  app.post("/api/link", { config: SENSITIVE }, async (req) => {
    await requireAdmin(req);
    if (await getLink()) throw new HttpError(409, "This server is already linked");
    const b = (req.body ?? {}) as { serverUrl?: string; code?: string; name?: string };
    let serverUrl: string;
    try {
      const u = new URL(String(b.serverUrl ?? ""));
      if (!["http:", "https:"].includes(u.protocol)) throw new Error();
      serverUrl = u.origin;
    } catch {
      throw new HttpError(400, "Server address is not valid");
    }
    let r: Response;
    try {
      r = await fetch(`${serverUrl}/api/instances/redeem`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: b.code, name: b.name }),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new HttpError(503, "The central server is not reachable");
    }
    const json = (await r.json().catch(() => ({}))) as { token?: string; instanceName?: string; ownerName?: string; error?: string };
    if (!r.ok || !json.token) throw new HttpError(r.status === 404 ? 400 : 502, json.error ?? "Linking failed");
    const link: LinkDoc = {
      _id: "link:central",
      docType: "link",
      serverUrl,
      token: json.token,
      instanceName: json.instanceName ?? "",
      ownerName: json.ownerName ?? "",
      linkedAt: new Date().toISOString(),
    };
    await store.put(link);
    return { serverUrl, instanceName: link.instanceName, ownerName: link.ownerName, linkedAt: link.linkedAt };
  });

  app.delete("/api/link", async (req) => {
    await requireAdmin(req);
    const link = await getLink();
    if (!link) throw new HttpError(404, "Not linked");
    const active = (await store.findAll<TournamentIndexDoc>({ docType: "tindex", "hall.state": "active" })).length;
    if (active) throw new HttpError(409, "Give back all tournaments first");
    await store.remove(link._id, link._rev!);
    return { ok: true };
  });

  app.get("/api/link/tournaments", async (req) => {
    await requireAdmin(req);
    const link = await getLink();
    if (!link) throw new HttpError(404, "Not linked");
    return central(link, "GET", "/instance/tournaments");
  });

  app.post("/api/link/checkout/:id", async (req, reply) => {
    const admin = await requireAdmin(req);
    const { id } = req.params as { id: string };
    if (!isTournamentId(id)) throw new HttpError(404, "Tournament not found");
    const link = await getLink();
    if (!link) throw new HttpError(404, "Not linked");
    // A released copy may lie in the trash here: taking the tournament again brings it back.
    const local = await store.indexWithTrash(id);
    if (local && !local.hall) throw new HttpError(409, "A tournament with this id was created here");
    if (local?.hall?.state === "active") return { id, state: "active" };

    const remote = await central<{ id: string; name: string; date?: string; db: string; master?: unknown }>(link, "POST", `/instance/checkout/${id}`);
    if (!local) {
      // The tournament document itself arrives with the replication.
      await createTournamentDb(couch, cfg.dbPrefix, { tournamentId: id, name: remote.name, date: remote.date }, { withDocument: false });
    } else {
      await setSecurity(couch, cfg.dbPrefix, id, { locked: false });
    }
    const hall = { state: "active" as const, serverUrl: link.serverUrl, remoteDb: remote.db, since: new Date().toISOString() };
    await store.put<TournamentIndexDoc>({
      ...(local ?? { _id: `tindex:${id}`, docType: "tindex", tournamentId: id, createdBy: admin._id, createdAt: new Date().toISOString() }),
      name: remote.name,
      date: remote.date,
      hall,
      deletedAt: undefined,
    });
    await takeMaster(store, remote.master);
    sync.start(id, link, remote.db);
    reply.code(201);
    return { id, state: "active" };
  });

  app.get("/api/link/sync/:id", async (req) => {
    await requireAdmin(req);
    const { id } = req.params as { id: string };
    return sync.status(id) ?? { running: false };
  });

  // Give back: push what is left, then unlock the central server, then make this copy read-only.
  // Without a connection this is refused on purpose - giving back without the last changes would
  // lose them (the lead's emergency exit on the central server exists for a broken hall computer).
  app.post("/api/link/release/:id", async (req) => {
    await requireAdmin(req);
    const { id } = req.params as { id: string };
    const link = await getLink();
    const local = isTournamentId(id) ? await store.tournamentIndex(id) : null;
    if (!link || local?.hall?.state !== "active") throw new HttpError(404, "Tournament is not held here");
    sync.stop(id);
    const markReleased = async () => {
      await setSecurity(couch, cfg.dbPrefix, id, { locked: true });
      await store.put<TournamentIndexDoc>({ ...local, hall: { ...local.hall!, state: "released" } });
    };
    let pushed: { written: number; failures: number };
    try {
      pushed = await sync.pushOnce(id, link, local.hall.remoteDb);
    } catch (e) {
      // The lead may have used the emergency exit on the central server: then this copy is no longer
      // the valid one. It becomes read-only here; nothing is deleted.
      const offered = await central<{ id: string; checkedOutTo: string | null }[]>(link, "GET", "/instance/tournaments").catch(() => null);
      if (offered && offered.find((x) => x.id === id)?.checkedOutTo !== "this") {
        await markReleased();
        return { ok: true, sent: 0, releasedCentrally: true };
      }
      sync.start(id, link, local.hall.remoteDb);
      app.log.error({ err: e }, "last changes before the return were not sent");
      throw new HttpError(503, "The last changes could not be sent");
    }
    if (pushed.failures > 0) {
      sync.start(id, link, local.hall.remoteDb);
      throw new HttpError(409, "The central server refused some changes");
    }
    try {
      await central(link, "POST", `/instance/release/${id}`);
    } catch (e) {
      sync.start(id, link, local.hall.remoteDb);
      throw e;
    }
    await markReleased();
    return { ok: true, sent: pushed.written };
  });

  // Resume the live replication of every held tournament after a restart.
  app.addHook("onReady", async () => {
    const link = await getLink();
    if (!link) return;
    for (const t of await store.findAll<TournamentIndexDoc>({ docType: "tindex", "hall.state": "active" })) {
      sync.start(t.tournamentId, link, t.hall!.remoteDb);
    }
  });
}
