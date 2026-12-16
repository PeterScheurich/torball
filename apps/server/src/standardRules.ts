// The standard rules: what a new tournament starts with. It gets a COPY, so a change here never
// touches an existing tournament. Everybody with an account sees them, admins change them.
import type { FastifyInstance, FastifyRequest } from "fastify";
import { cleanRules, withDefaults, type Rules } from "@tt/shared";
import { HttpError } from "./errors.ts";
import type { Store, UserDoc } from "./store.ts";

interface RulesDoc {
  _id: string;
  _rev?: string;
  docType: "standardRules";
  value: Partial<Rules>;
}
const ID = "standard:rules";

/** How often the teams meet belongs to the mode of each tournament, so it is no standard rule. */
function withoutMode(rules: Partial<Rules> = {}): Partial<Rules> {
  const { mode: _mode, ...rest } = rules;
  return rest;
}

/** Complete rules for a new tournament, or undefined while nobody has changed anything. */
export async function standardRules(store: Store): Promise<Rules | undefined> {
  const doc = await store.get<RulesDoc>(ID);
  return doc ? withDefaults(withoutMode(doc.value)) : undefined;
}

export function registerStandardRules(app: FastifyInstance, { store, requireUser }: { store: Store; requireUser(req: FastifyRequest): Promise<UserDoc> }) {
  async function requireAdmin(req: FastifyRequest) {
    if ((await requireUser(req)).globalRole !== "admin") throw new HttpError(403, "Only admins change the standard rules");
  }

  app.get("/api/standard-rules", async (req) => {
    await requireUser(req);
    return { value: withoutMode((await store.get<RulesDoc>(ID))?.value) };
  });

  /** Only the changed fields; the others stay. */
  app.put("/api/standard-rules", async (req) => {
    await requireAdmin(req);
    const change = cleanRules(req.body);
    if (!change) throw new HttpError(400, "The rules are not valid");
    const old = await store.get<RulesDoc>(ID);
    const value = withoutMode({ ...old?.value, ...change });
    const doc = await store.put<RulesDoc>({ ...(old ?? { _id: ID, docType: "standardRules" }), value });
    return { value: doc.value };
  });

  /** Back to what the program brings along. */
  app.delete("/api/standard-rules", async (req) => {
    await requireAdmin(req);
    const old = await store.get<RulesDoc>(ID);
    if (old) await store.remove(old._id, old._rev!);
    return { value: {} };
  });
}
