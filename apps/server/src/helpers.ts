// Helpers without an account: people at the scorer's table open a link, scan a QR code or type a
// code, and may then record results or protocols of exactly ONE tournament.
//
// - One link per tournament and role. It can be shared with several devices.
// - The code is stored readable: the lead has to be able to show the QR code again. It opens nothing
//   but recording in this one tournament, and the system database is admin-only.
// - A helper session stays tied to the code. Replacing or deleting the link therefore signs out
//   everybody who used it, with the next request.
// - Links belong to the server that made them: a hall server has its own.
import { randomInt } from "node:crypto";
import { networkInterfaces } from "node:os";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Config } from "./config.ts";
import { HttpError } from "./errors.ts";
import { readSettings } from "./settings.ts";
import { endSession, startSession, type Helper } from "./auth.ts";
import { HELPER_ROLES, helperLinkId, sha256, type HelperLinkDoc, type HelperRole, type Store, type TournamentIndexDoc } from "./store.ts";

/** More than for accounts: a whole hall shares one address. 59 bits are not guessed at this pace. */
const ENTER_LIMIT = { rateLimit: { max: 60, timeWindow: "10 minutes" } };
// No 0/O/1/I/L: the code may be read off one screen and typed into another.
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from({ length: 12 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
const readable = (code: string) => code.match(/.{4}/g)!.join("-");
const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];

interface Ctx {
  cfg: Config;
  store: Store;
  requireLead(req: FastifyRequest): Promise<{ id: string }>;
}

export const publicHelper = (h: Helper) => ({
  id: "helper",
  email: "",
  name: "",
  globalRole: "user",
  helper: { tournamentId: h.tournamentId, role: h.role },
});

/** Addresses under which OTHER devices reach this server. Empty: only this computer does. */
export function addressesFor(cfg: Config, publicUrl: string | undefined, req: FastifyRequest): string[] {
  if (publicUrl) return [publicUrl];
  if (!LOOPBACK.includes(req.hostname)) return [`${req.protocol}://${req.host}`];
  if (LOOPBACK.includes(cfg.host)) return [];
  const port = req.host.match(/:(\d+)$/)?.[1];
  return Object.values(networkInterfaces())
    .flatMap((list) => list ?? [])
    .filter((a) => a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254."))
    .map((a) => `${req.protocol}://${a.address}${port ? `:${port}` : ""}`);
}

export function registerHelpers(app: FastifyInstance, { cfg, store, requireLead }: Ctx) {
  const roleOf = (req: FastifyRequest): HelperRole => {
    const { role } = req.params as { role: string };
    if (!(HELPER_ROLES as readonly string[]).includes(role)) throw new HttpError(400, "Unknown role");
    return role as HelperRole;
  };

  app.get("/api/tournaments/:id/helpers", async (req) => {
    const { id } = await requireLead(req);
    const links = await Promise.all(HELPER_ROLES.map((role) => store.get<HelperLinkDoc>(helperLinkId(id, role))));
    return {
      links: links.flatMap((l) => (l ? [{ role: l.role, code: readable(l.code), createdAt: l.createdAt }] : [])),
      addresses: addressesFor(cfg, (await readSettings(store, cfg)).publicUrl, req),
    };
  });

  /** Creates the link of a role, or replaces it. */
  app.post("/api/tournaments/:id/helpers/:role", async (req) => {
    const { id } = await requireLead(req);
    const role = roleOf(req);
    const old = await store.get<HelperLinkDoc>(helperLinkId(id, role));
    const doc = await store.put<HelperLinkDoc>({
      _id: helperLinkId(id, role),
      ...(old ? { _rev: old._rev } : {}),
      docType: "helper",
      tournamentId: id,
      role,
      code: newCode(),
      createdAt: new Date().toISOString(),
    });
    return { role, code: readable(doc.code), createdAt: doc.createdAt };
  });

  app.delete("/api/tournaments/:id/helpers/:role", async (req) => {
    const { id } = await requireLead(req);
    const old = await store.get<HelperLinkDoc>(helperLinkId(id, roleOf(req)));
    if (old) await store.remove(old._id, old._rev!);
    return { ok: true };
  });

  /** Public: sign a device in with the code. */
  app.post("/api/helper/enter", { config: ENTER_LIMIT }, async (req, reply) => {
    const b = (req.body ?? {}) as { code?: unknown };
    const code = String(b.code ?? "").replace(/[-\s]/g, "").toUpperCase();
    const [link] = code.length === 12 ? await store.findAll<HelperLinkDoc>({ docType: "helper", code }) : [];
    const index = link && (await store.get<TournamentIndexDoc>(`tindex:${link.tournamentId}`));
    if (!link || !index) throw new HttpError(404, "The helper code is not valid");
    const helper = { tournamentId: link.tournamentId, role: link.role, codeHash: sha256(link.code) };
    await endSession(store, req, reply); // the device may have been signed in as somebody else
    await startSession(store, reply, { helper }, cfg.cookieSecure);
    return publicHelper({ ...helper, name: "" });
  });
}
