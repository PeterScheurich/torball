import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import { ROLES, couchRole, isTournamentId, tournamentDbName, type Role } from "@tt/shared";
import type { Config } from "./config.ts";
import type { Couch } from "./couch.ts";
import type { MemberDoc, Store, TournamentIndexDoc, UserDoc } from "./store.ts";
import { createTournamentDb } from "./tournamentDb.ts";
import { HttpError } from "./errors.ts";
import { registerHeaders } from "./headers.ts";
import { registerAccounts } from "./accounts.ts";
import { registerHall, instanceFromRequest } from "./hall.ts";
import { registerMasterData } from "./masterData.ts";
import { registerModes } from "./modes.ts";
import { readSettings, registerSettings } from "./settings.ts";
import { registerStandardRules, standardRules } from "./standardRules.ts";
import { registerPublicPages } from "./publicPages.ts";
import { registerTrash } from "./trash.ts";
import { addressesFor, publicHelper, registerHelpers } from "./helpers.ts";
import { endSession, hashPassword, passwordProblem, ownUser, sameSecret, startSession, whoIs } from "./auth.ts";

export const SENSITIVE_LIMIT = { rateLimit: { max: 20, timeWindow: "10 minutes" } };
const isRole = (r: unknown): r is Role => typeof r === "string" && (ROLES as readonly string[]).includes(r);


export async function buildApp(cfg: Config, couch: Couch, store: Store): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? "info" }, trustProxy: ["loopback", "linklocal", "uniquelocal"] });
  registerHeaders(app, cfg);
  await app.register(cookie);
  await app.register(rateLimit, { global: false });

  app.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
    const status = err instanceof HttpError ? err.status : (err.statusCode ?? 500);
    if (status >= 500) {
      req.log.error(err);
      return reply.code(500).send({ error: "Internal error" });
    }
    return reply.code(status).send({ error: err.message });
  });

  async function requireWho(req: FastifyRequest) {
    const who = await whoIs(store, req);
    if (!who) throw new HttpError(401, "Not signed in");
    return who;
  }

  /** A person with an account. Helpers who came with a code are refused: the default for every route. */
  async function requireUser(req: FastifyRequest): Promise<UserDoc> {
    const who = await requireWho(req);
    if (!who.user) throw new HttpError(403, "This needs an account");
    return who.user;
  }

  /** The caller's role in ONE tournament, with or without an account. 404 for everybody else. */
  async function requireRoleIn(req: FastifyRequest, tournamentId: string): Promise<{ name: string; role: Role }> {
    const who = await requireWho(req);
    const role = who.user ? await roleIn(who.user, tournamentId) : who.helper.tournamentId === tournamentId && (await store.tournamentIndex(tournamentId)) ? who.helper.role : null;
    if (!role) throw new HttpError(404, "Tournament not found");
    return { name: who.user ? who.user._id : who.helper.name, role };
  }

  /** The user's role in a tournament. A global admin acts as tournament lead everywhere. */
  async function roleIn(user: UserDoc, tournamentId: string): Promise<Role | null> {
    if (!isTournamentId(tournamentId)) return null;
    if (!(await store.tournamentIndex(tournamentId))) return null;
    if (user.globalRole === "admin") return "lead";
    return (await store.member(tournamentId, user._id))?.role ?? null;
  }

  // ---------- setup and sign-in ----------

  app.get("/api/setup", async () => ({ needed: !(await store.anyUser()), codeRequired: !!cfg.setupCode, ...(cfg.demo ? { demo: true } : {}) }));

  app.post("/api/setup", { config: SENSITIVE_LIMIT }, async (req, reply) => {
    const b = (req.body ?? {}) as { name?: string; email?: string; password?: string; code?: string };
    if (cfg.setupCode && !sameSecret(String(b.code ?? ""), cfg.setupCode)) throw new HttpError(403, "Setup code is wrong");
    if (await store.anyUser()) throw new HttpError(409, "Setup is already done");
    const name = String(b.name ?? "").trim();
    const email = String(b.email ?? "").trim().toLowerCase();
    if (!name || !/^[^@\s]+@[^@\s]+$/.test(email)) throw new HttpError(400, "Name and a valid e-mail address are required");
    const problem = passwordProblem(String(b.password ?? ""), { name, email });
    if (problem) throw new HttpError(400, problem);
    // Fixed id: two concurrent setups cannot both create an admin - CouchDB rejects the second.
    const user = await store.createUserOnce({
      _id: "user:first",
      docType: "user",
      email,
      name,
      globalRole: "admin",
      passwordHash: await hashPassword(String(b.password)),
      createdAt: new Date().toISOString(),
    });
    if (!user) throw new HttpError(409, "Setup is already done");
    await startSession(store, reply, { userId: user._id }, cfg.cookieSecure);
    return ownUser(user);
  });

  app.post("/api/logout", async (req, reply) => {
    await endSession(store, req, reply);
    return { ok: true };
  });

  app.get("/api/me", async (req) => {
    const who = await requireWho(req);
    return who.user ? ownUser(who.user) : publicHelper(who.helper);
  });

  const { confirmPassword } = registerAccounts(app, { cfg, store, requireUser, sensitive: SENSITIVE_LIMIT });
  registerSettings(app, { cfg, couch, store, requireUser, confirmPassword, sensitive: SENSITIVE_LIMIT });

  registerMasterData(app, { store, requireUser });
  registerModes(app, { store, requireUser });
  registerStandardRules(app, { store, requireUser });
  registerPublicPages(app, { cfg, couch, store });

  // ---------- tournaments ----------

  /**
   * Name, date and venue live in the tournament's own document (so they can be changed offline); the index
   * carries a copy for the lists. This brings the copy up to date. Best effort: a list must not fail
   * because one tournament database does not answer or somebody else just updated the index.
   */
  async function refreshed(doc: TournamentIndexDoc): Promise<TournamentIndexDoc> {
    try {
      const t = await couch.get<{ name?: unknown; date?: unknown; venue?: unknown; closedAt?: unknown }>(`/${tournamentDbName(cfg.dbPrefix, doc.tournamentId)}/tournament`);
      if (!t || typeof t.name !== "string" || !t.name.trim()) return doc;
      const date = typeof t.date === "string" && t.date ? t.date : undefined;
      const venue = typeof t.venue === "string" && t.venue ? t.venue : undefined;
      const closed = !!t.closedAt;
      const has = async (kind: string) => {
        const range = `startkey=${encodeURIComponent(`"${kind}:"`)}&endkey=${encodeURIComponent(`"${kind};"`)}`;
        const r = await couch.get<{ rows: unknown[] }>(`/${tournamentDbName(cfg.dbPrefix, doc.tournamentId)}/_all_docs?limit=1&${range}`);
        return !!r?.rows.length;
      };
      const started = closed ? !!doc.started : (await has("result")) || (await has("event"));
      if (t.name === doc.name && date === doc.date && venue === doc.venue && closed === !!doc.closed && started === !!doc.started) return doc;
      return await store.put<TournamentIndexDoc>({ ...doc, name: t.name, date, venue, closed, started });
    } catch {
      return doc;
    }
  }

  app.get("/api/tournaments", async (req) => {
    const user = await requireUser(req);
    const index = async (id: string) => store.tournamentIndex(id);
    let list: { doc: TournamentIndexDoc; role: Role }[];
    if (user.globalRole === "admin") {
      const all = await store.findAll<TournamentIndexDoc>({ docType: "tindex" });
      list = all.filter((doc) => !doc.deletedAt).map((doc) => ({ doc, role: "lead" as Role }));
    } else {
      const mine = await store.membershipsOf(user._id);
      list = (await Promise.all(mine.map(async (m) => ({ doc: await index(m.tournamentId), role: m.role }))))
        .filter((x): x is { doc: TournamentIndexDoc; role: Role } => !!x.doc);
    }
    const current = await Promise.all(list.map(async (x) => ({ ...x, doc: await refreshed(x.doc) })));
    return current
      .map(({ doc, role }) => ({ id: doc.tournamentId, name: doc.name, date: doc.date, venue: doc.venue, role, closed: !!doc.closed, started: !!doc.started, ...lockInfo(doc) }))
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.name.localeCompare(b.name));
  });

  // Every signed-in person may create a tournament and becomes its lead (decision 2026-12-15).
  app.post("/api/tournaments", async (req, reply) => {
    const user = await requireUser(req);
    const b = (req.body ?? {}) as { name?: string; date?: string; venue?: string; nextMatchday?: boolean };
    const name = String(b.name ?? "").trim();
    if (!name || name.length > 120) throw new HttpError(400, "A name (up to 120 characters) is required");
    const date = b.date && /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : undefined;
    const venue = b.venue ? String(b.venue).slice(0, 200) : undefined;
    const tournamentId = randomUUID().replaceAll("-", "");
    // The next matchday brings the rules of the one before along.
    const rules = b.nextMatchday === true ? undefined : await standardRules(store);
    await createTournamentDb(couch, cfg.dbPrefix, { tournamentId, name, date, venue }, { rules });
    await store.put<MemberDoc>({ _id: `member:${tournamentId}:${user._id}`, docType: "member", tournamentId, userId: user._id, role: "lead" });
    await store.put<TournamentIndexDoc>({
      _id: `tindex:${tournamentId}`,
      docType: "tindex",
      tournamentId,
      name,
      date,
      venue,
      createdBy: user._id,
      createdAt: new Date().toISOString(),
    });
    reply.code(201);
    return { id: tournamentId, name, date, role: "lead" };
  });

  app.get("/api/tournaments/:id", async (req) => {
    const { id } = req.params as { id: string };
    const { role } = await requireRoleIn(req, id);
    const index = await store.tournamentIndex(id);
    if (!index) throw new HttpError(404, "Tournament not found");
    const doc = await refreshed(index);
    return { id, name: doc.name, date: doc.date, role, db: tournamentDbName(cfg.dbPrefix, id), publicAddress: addressesFor(cfg, (await readSettings(store, cfg)).publicUrl, req)[0], ...lockInfo(doc) };
  });

  /**
   * Why a tournament may be read-only HERE:
   *  - checkedOutTo: on the central server, while a hall server holds it;
   *  - hall: on a hall server, "active" while it holds it, "released" after giving it back.
   */
  function lockInfo(doc: TournamentIndexDoc) {
    return {
      ...(doc.checkout ? { checkedOutTo: { name: doc.checkout.instanceName, since: doc.checkout.since } } : {}),
      ...(doc.hall ? { hall: { state: doc.hall.state, server: doc.hall.serverUrl } } : {}),
    };
  }

  registerHall(app, { cfg, couch, store, requireUser, roleIn });

  // ---------- members (only the lead grants rights, decision 2026-12-15) ----------

  async function requireLead(req: FastifyRequest) {
    const user = await requireUser(req);
    const { id } = req.params as { id: string };
    // 404 instead of 403 for strangers: do not reveal that the tournament exists.
    const role = await roleIn(user, id);
    if (!role) throw new HttpError(404, "Tournament not found");
    if (role !== "lead") throw new HttpError(403, "Only the tournament lead manages access");
    return { user, id };
  }

  registerHelpers(app, { cfg, store, requireLead });
  registerTrash(app, { cfg, couch, store, requireUser, requireLead });

  app.get("/api/tournaments/:id/members", async (req) => {
    const { id } = await requireLead(req);
    const members = await store.membersOf(id);
    return Promise.all(
      members.map(async (m) => {
        const u = await store.get<UserDoc>(m.userId);
        return { userId: m.userId, name: u?.name ?? "?", email: u?.email ?? "", role: m.role };
      }),
    );
  });

  /**
   * Who can be chosen: admins see every account, others the people they invited and those who already
   * have rights in a tournament they lead. Never a list of all accounts (privacy).
   */
  async function candidates(me: UserDoc) {
    const users = (await store.findAll<UserDoc>({ docType: "user" })).filter((u) => !u.locked && u._id !== me._id);
    if (me.globalRole === "admin") return users;
    const led = (await store.membershipsOf(me._id)).filter((m) => m.role === "lead");
    const known = new Set((await Promise.all(led.map((m) => store.membersOf(m.tournamentId)))).flat().map((m) => m.userId));
    return users.filter((u) => u.invitedBy === me._id || known.has(u._id));
  }

  app.get("/api/tournaments/:id/candidates", async (req) => {
    const { user } = await requireLead(req);
    return (await candidates(user)).map((u) => ({ userId: u._id, name: u.name, email: u.email })).sort((a, b) => a.name.localeCompare(b.name));
  });

  app.put("/api/tournaments/:id/members", { config: SENSITIVE_LIMIT }, async (req) => {
    const { user, id } = await requireLead(req);
    const b = (req.body ?? {}) as { userId?: string; role?: string };
    if (!isRole(b.role)) throw new HttpError(400, "Unknown role");
    const target = (await candidates(user)).find((u) => u._id === b.userId);
    if (!target) throw new HttpError(404, "This person cannot be chosen");
    const existing = await store.member(id, target._id);
    if (existing?.role === "lead" && b.role !== "lead") await keepOneLead(id, target._id);
    await store.put<MemberDoc>({
      ...existing,
      _id: `member:${id}:${target._id}`,
      docType: "member",
      tournamentId: id,
      userId: target._id,
      role: b.role,
    });
    return { userId: target._id, name: target.name, role: b.role };
  });

  app.delete("/api/tournaments/:id/members/:userId", async (req) => {
    const { id } = await requireLead(req);
    const { userId } = req.params as { userId: string };
    const m = await store.member(id, userId);
    if (!m) throw new HttpError(404, "Not a member");
    if (m.role === "lead") await keepOneLead(id, userId);
    await store.remove(m._id, m._rev!);
    return { ok: true };
  });

  async function keepOneLead(tournamentId: string, leaving: string) {
    const leads = (await store.membersOf(tournamentId)).filter((m) => m.role === "lead" && m.userId !== leaving);
    if (leads.length === 0) throw new HttpError(409, "A tournament needs at least one lead");
  }

  // ---------- database access for devices (replication) ----------
  await app.register(async (scope) => {
    // Bodies are forwarded untouched.
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser("*", { parseAs: "buffer" }, (_req, body, done) => done(null, body));

    scope.all("/db/*", async (req, reply) => forward(req, reply));
  });

  // Paths a replicating device needs. Design documents, _security, _index and the like never pass.
  const ALLOWED = new Set(["", "_all_docs", "_bulk_docs", "_bulk_get", "_changes", "_revs_diff", "_local", "_ensure_full_commit"]);

  async function forward(req: FastifyRequest, reply: FastifyReply) {
    const rest = req.url.slice("/db/".length);
    const [pathPart = "", query = ""] = rest.split(/\?(.*)/s);
    const segments = pathPart.split("/");
    const dbName = decodeURIComponent(segments[0] ?? "");
    const tournamentId = dbName.startsWith(`${cfg.dbPrefix}t_`) ? dbName.slice(cfg.dbPrefix.length + 2) : "";
    if (!isTournamentId(tournamentId) || dbName !== tournamentDbName(cfg.dbPrefix, tournamentId)) throw new HttpError(404, "Not found");

    // Two kinds of callers: a person (session cookie) with their tournament role, or a linked hall
    // server (bearer token) - only for the tournament it holds, with no role at all: the database
    // lets exactly the holder write while the tournament is checked out.
    let identity: { name: string; roles: string[] };
    const instance = await instanceFromRequest(store, req);
    if (instance) {
      const index = await store.tournamentIndex(tournamentId);
      if (index?.checkout?.instanceId !== instance._id) throw new HttpError(404, "Not found");
      identity = { name: instance.couchName, roles: [] };
    } else {
      const { name, role } = await requireRoleIn(req, tournamentId);
      identity = { name, roles: [couchRole(tournamentId, role)] };
      // A closed tournament: without a role the database refuses each document of everyone but the
      // lead (who may open it again). Devices then show the change as refused instead of retrying.
      if (role !== "lead" && segments[1] === "_bulk_docs") {
        const t = await couch.get<{ closedAt?: string }>(`/${dbName}/tournament`);
        if (t?.closedAt) identity.roles = [couchRole(tournamentId, "reader")];
      }
    }
    const first = decodeURIComponent(segments[1] ?? "");
    if (!ALLOWED.has(first) && first.startsWith("_")) throw new HttpError(403, "Not available");

    const abort = new AbortController();
    req.raw.on("close", () => abort.abort());
    const body = req.body instanceof Buffer && req.body.length > 0 ? req.body : undefined;
    const r = await fetch(`${cfg.couchUrl}/${pathPart}${query ? `?${query}` : ""}`, {
      method: req.method,
      // A fresh header set: anything the device sent about identity is dropped.
      headers: {
        "content-type": String(req.headers["content-type"] ?? "application/json"),
        accept: String(req.headers.accept ?? "application/json"),
        ...couch.proxyHeaders(identity.name, identity.roles),
      },
      body,
      signal: abort.signal,
    }).catch((e) => {
      if (abort.signal.aborted) return null;
      throw e;
    });
    if (!r) return reply;
    reply.code(r.status);
    for (const h of ["content-type", "etag", "cache-control"]) {
      const v = r.headers.get(h);
      if (v) reply.header(h, v);
    }
    return reply.send(r.body ? Readable.fromWeb(r.body as import("node:stream/web").ReadableStream) : "");
  }

  return app;
}
