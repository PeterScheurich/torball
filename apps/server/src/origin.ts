// Changes only from the app's own page (security review 2026-12-17).
// The session cookie is SameSite=lax, and "site" means the registrable domain: any other page under the
// same domain (here a WordPress site next door) counts as the same site, so the browser would send the
// cookie along with a form or script request from there. Browsers say where a request comes from
// (Origin, Sec-Fetch-Site); a change whose origin is not this app is refused. Programs without a
// browser - a linked hall, scripts - send neither header and are not affected: they carry no cookie
// of somebody else.
import type { FastifyInstance } from "fastify";
import type { Config } from "./config.ts";
import { HttpError } from "./errors.ts";
import { readSettings } from "./settings.ts";
import type { Store } from "./store.ts";

const READING = new Set(["GET", "HEAD", "OPTIONS"]);

export interface Request {
  method: string;
  /** The Origin header, if any. */
  origin?: string;
  /** The Sec-Fetch-Site header, if any. */
  site?: string;
  /** Host and port this request was addressed to. */
  host: string;
  /** Further own addresses (host and port), e.g. the public address behind a proxy. */
  known: string[];
}

/** True if a change comes from a page that is not this app. */
export function fromElsewhere(r: Request) {
  if (READING.has(r.method)) return false;
  if (r.origin !== undefined) {
    let host: string;
    try {
      host = new URL(r.origin).host.toLowerCase();
    } catch {
      return true; // "null" and anything unreadable
    }
    return ![r.host, ...r.known].some((h) => h.toLowerCase() === host);
  }
  return r.site !== undefined && r.site !== "same-origin" && r.site !== "none";
}

const hostOf = (url: string | undefined) => {
  try {
    return url ? [new URL(url).host] : [];
  } catch {
    return [];
  }
};

export function registerOriginCheck(app: FastifyInstance, cfg: Config, store: Store) {
  app.addHook("onRequest", async (req) => {
    const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
    const r: Request = { method: req.method, origin: one(req.headers.origin), site: one(req.headers["sec-fetch-site"]), host: req.host, known: [req.headers.host ?? "", ...hostOf(cfg.publicUrl)] };
    if (!fromElsewhere(r)) return;
    // The public address set in the app is read only when it is needed.
    if (r.origin && !fromElsewhere({ ...r, known: [...r.known, ...hostOf((await readSettings(store, cfg)).publicUrl)] })) return;
    throw new HttpError(403, "Request from another page refused");
  });
}
