// Module "Stammdaten": clubs, teams and referees that tournaments copy from. Everybody with an
// account reads them, admins and managers change them (decision 2026-12-15). Contact data goes to
// those two only: a plain account has no use for other people's phone numbers.
import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { MASTER_FIELDS, MASTER_KINDS, type MasterKind } from "@tt/shared";
import { HttpError } from "./errors.ts";
import type { Store, UserDoc } from "./store.ts";

type MasterDoc = { _id: string; _rev?: string; docType: MasterKind } & Record<string, unknown>;
const CONTACT = ["contactName", "contactPhone", "contactEmail", "phone", "email"];
const REQUIRED: Record<MasterKind, string[]> = { club: ["name"], clubTeam: ["name", "clubId"], masterReferee: ["lastName"] };

export function registerMasterData(app: FastifyInstance, { store, requireUser }: { store: Store; requireUser(req: FastifyRequest): Promise<UserDoc> }) {
  const mayEdit = (u: UserDoc) => u.globalRole !== "user";

  async function requireEditor(req: FastifyRequest) {
    const user = await requireUser(req);
    if (!mayEdit(user)) throw new HttpError(403, "Only admins and managers change the master data");
    const { kind } = req.params as { kind: string };
    if (!(MASTER_KINDS as string[]).includes(kind)) throw new HttpError(404, "Not found");
    return kind as MasterKind;
  }

  const visible = (doc: MasterDoc, contacts: boolean) => {
    const { _id, _rev: _r, docType: _t, ...fields } = doc;
    if (!contacts) for (const f of CONTACT) delete fields[f];
    return { id: _id, ...fields };
  };

  /** Only known fields, trimmed; an empty text removes the field. */
  async function clean(kind: MasterKind, body: unknown, old: Record<string, unknown> = {}) {
    const b = (body ?? {}) as Record<string, unknown>;
    const out = { ...old };
    for (const f of MASTER_FIELDS[kind]) {
      if (!(f in b)) continue;
      const v = typeof b[f] === "string" ? (b[f] as string).trim().slice(0, 200) : f === "licence" ? b[f] === true : undefined;
      if (v) out[f] = v;
      else delete out[f];
    }
    if (REQUIRED[kind].some((f) => !out[f])) throw new HttpError(400, "A name is missing");
    if (out.clubId && (await store.get<MasterDoc>(String(out.clubId)))?.docType !== "club") throw new HttpError(400, "Unknown club");
    return out;
  }

  app.get("/api/master", async (req) => {
    const user = await requireUser(req);
    const docs = await store.findAll<MasterDoc>({ docType: { $in: MASTER_KINDS } });
    return Object.fromEntries(MASTER_KINDS.map((k) => [k, docs.filter((d) => d.docType === k).map((d) => visible(d, mayEdit(user)))]));
  });

  app.post("/api/master/:kind", async (req, reply) => {
    const kind = await requireEditor(req);
    const fields = await clean(kind, req.body);
    reply.code(201);
    return visible(await store.put<MasterDoc>({ ...fields, _id: `${kind}:${randomUUID()}`, docType: kind }), true);
  });

  async function existing(req: FastifyRequest, kind: MasterKind) {
    const { id } = req.params as { id: string };
    const doc = await store.get<MasterDoc>(id);
    // The id comes from the address: it must be master data of this kind, not just any document.
    if (doc?.docType !== kind) throw new HttpError(404, "Not found");
    return doc;
  }

  app.put("/api/master/:kind/:id", async (req) => {
    const kind = await requireEditor(req);
    const { _id, _rev, docType, ...old } = await existing(req, kind);
    return visible(await store.put<MasterDoc>({ ...(await clean(kind, req.body, old)), _id, _rev, docType }), true);
  });

  app.delete("/api/master/:kind/:id", async (req) => {
    const kind = await requireEditor(req);
    const doc = await existing(req, kind);
    if (kind === "club") {
      const used = await store.findAll<MasterDoc>({ docType: { $in: ["clubTeam", "masterReferee"] }, clubId: doc._id });
      if (used.length) throw new HttpError(409, "The club still has teams or referees");
    }
    await store.remove(doc._id, doc._rev!);
    return { ok: true };
  });
}

/** What a hall server takes along: clubs and teams without contact data, no referees. */
export async function masterForHall(store: Store) {
  const docs = await store.findAll<MasterDoc>({ docType: { $in: ["club", "clubTeam"] } });
  return docs.map(({ _rev, ...d }) => {
    for (const f of CONTACT) delete d[f];
    return d;
  });
}

/** Hall server: what is missing here is added, what exists stays as it is. */
export async function takeMaster(store: Store, docs: unknown) {
  if (!Array.isArray(docs)) return;
  for (const d of docs as MasterDoc[]) {
    if (!["club", "clubTeam"].includes(d?.docType) || typeof d._id !== "string" || !d._id.startsWith(`${d.docType}:`)) continue;
    if (await store.get(d._id)) continue;
    const fields = Object.fromEntries(MASTER_FIELDS[d.docType].filter((f) => typeof d[f] === "string" && !CONTACT.includes(f)).map((f) => [f, d[f]]));
    await store.put<MasterDoc>({ ...fields, _id: d._id, docType: d.docType });
  }
}
