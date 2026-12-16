// Own tournament modes (module "finals") as templates. A tournament gets a COPY: changing or
// deleting a template never touches a tournament. Everybody with an account uses them, admins and
// managers keep them.
import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { cleanMode, type ModeSettings } from "@tt/shared";
import { HttpError } from "./errors.ts";
import type { Store, UserDoc } from "./store.ts";

interface ModeDoc {
  _id: string;
  _rev?: string;
  docType: "mode";
  name: string;
  value: ModeSettings;
}

export function registerModes(app: FastifyInstance, { store, requireUser }: { store: Store; requireUser(req: FastifyRequest): Promise<UserDoc> }) {
  async function requireEditor(req: FastifyRequest) {
    if ((await requireUser(req)).globalRole === "user") throw new HttpError(403, "Only admins and managers change the templates");
  }

  const all = () => store.findAll<ModeDoc>({ docType: "mode" });

  app.get("/api/modes", async (req) => {
    await requireUser(req);
    return (await all()).map(({ _id, name, value }) => ({ id: _id, name, value })).sort((a, b) => a.name.localeCompare(b.name));
  });

  /** The same name replaces the template. */
  app.post("/api/modes", async (req, reply) => {
    await requireEditor(req);
    const { name, value } = (req.body ?? {}) as { name?: unknown; value?: unknown };
    const clean = cleanMode(value);
    if (typeof name !== "string" || !name.trim() || name.length > 80 || !clean) throw new HttpError(400, "Name or mode is not valid");
    const old = (await all()).find((x) => x.name === name.trim());
    const doc = await store.put<ModeDoc>({ _id: old?._id ?? `mode:${randomUUID()}`, ...(old ? { _rev: old._rev } : {}), docType: "mode", name: name.trim(), value: clean });
    reply.code(201);
    return { id: doc._id, name: doc.name, value: doc.value };
  });

  app.delete("/api/modes/:id", async (req) => {
    await requireEditor(req);
    const doc = await store.get<ModeDoc>((req.params as { id: string }).id);
    if (doc?.docType !== "mode") throw new HttpError(404, "Not found");
    await store.remove(doc._id, doc._rev!);
    return { ok: true };
  });
}
