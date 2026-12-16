// Module "Papierkorb": a deleted tournament can be restored for TRASH_DAYS, then its database and
// everything that belongs to it is removed for good (decision 2026-12-15).
import type { FastifyInstance, FastifyRequest } from "fastify";
import { isTournamentId, tournamentDbName } from "@tt/shared";
import type { Config } from "./config.ts";
import type { Couch } from "./couch.ts";
import { HttpError } from "./errors.ts";
import type { SessionDoc, Store, TournamentIndexDoc, UserDoc } from "./store.ts";

export const TRASH_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

interface Deps {
  cfg: Config;
  couch: Couch;
  store: Store;
  requireUser(req: FastifyRequest): Promise<UserDoc>;
  requireLead(req: FastifyRequest): Promise<{ user: UserDoc; id: string }>;
}

async function purge({ cfg, couch, store }: Pick<Deps, "cfg" | "couch" | "store">, doc: TournamentIndexDoc) {
  const id = doc.tournamentId;
  await couch.request("DELETE", `/${tournamentDbName(cfg.dbPrefix, id)}`, undefined, [200, 202, 404]);
  const related = await Promise.all([
    store.findAll<{ _id: string; _rev: string }>({ docType: { $in: ["member", "helper"] }, tournamentId: id }),
    store.findAll<SessionDoc>({ docType: "session", "helper.tournamentId": id }),
  ]);
  for (const d of related.flat()) await store.remove(d._id, d._rev!);
  // Last: if something above fails, the next run finds the tournament again.
  await store.remove(doc._id, doc._rev!);
}

/** Removes what has been in the trash long enough. Returns how many. */
export async function emptyTrash(deps: Pick<Deps, "cfg" | "couch" | "store">, now = Date.now()) {
  const old = (await deps.store.findAll<TournamentIndexDoc>({ docType: "tindex", deletedAt: { $exists: true } })).filter(
    (d) => now - Date.parse(d.deletedAt!) > TRASH_DAYS * DAY,
  );
  for (const d of old) await purge(deps, d);
  return old.length;
}

export function registerTrash(app: FastifyInstance, deps: Deps) {
  const { store } = deps;

  app.delete("/api/tournaments/:id", async (req) => {
    const { id } = await deps.requireLead(req);
    const doc = (await store.tournamentIndex(id))!;
    if (doc.checkout || doc.hall?.state === "active") throw new HttpError(409, "The tournament is with a hall server");
    await store.put<TournamentIndexDoc>({ ...doc, deletedAt: new Date().toISOString() });
    return { ok: true, days: TRASH_DAYS };
  });

  /** A trashed tournament the person leads (or any, for an admin). */
  async function trashed(req: FastifyRequest) {
    const user = await deps.requireUser(req);
    const { id } = req.params as { id: string };
    const doc = isTournamentId(id) ? await store.indexWithTrash(id) : null;
    if (!doc?.deletedAt || !(await leads(user, id))) throw new HttpError(404, "Tournament not found");
    return doc;
  }
  const leads = async (user: UserDoc, id: string) => user.globalRole === "admin" || (await store.member(id, user._id))?.role === "lead";

  app.get("/api/trash", async (req) => {
    const user = await deps.requireUser(req);
    const all = await store.findAll<TournamentIndexDoc>({ docType: "tindex", deletedAt: { $exists: true } });
    const mine = [];
    for (const d of all) if (await leads(user, d.tournamentId)) mine.push(d);
    return mine
      .sort((a, b) => b.deletedAt!.localeCompare(a.deletedAt!))
      .map((d) => ({
        id: d.tournamentId,
        name: d.name,
        date: d.date,
        removedOn: new Date(Date.parse(d.deletedAt!) + TRASH_DAYS * DAY).toISOString(),
      }));
  });

  app.post("/api/trash/:id/restore", async (req) => {
    const { deletedAt: _gone, ...doc } = await trashed(req);
    await store.put<TournamentIndexDoc>(doc);
    return { ok: true };
  });

  app.delete("/api/trash/:id", async (req) => {
    await purge(deps, await trashed(req));
    return { ok: true };
  });
}
