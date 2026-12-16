// Admin access to CouchDB. Only the server holds these credentials; people never get a CouchDB
// account. Their requests reach CouchDB through the proxy in app.ts (/db/...) with proxy authentication.
import { createHmac } from "node:crypto";
import type { Config } from "./config.ts";

export class CouchError extends Error {
  status: number;
  body: unknown;
  constructor(status: number, body: unknown, message: string) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

export interface Couch {
  url: string;
  request<T = any>(method: string, path: string, body?: unknown, ok?: number[]): Promise<T>;
  /** Like request, but returns null on 404. */
  get<T = any>(path: string): Promise<T | null>;
  proxyHeaders(name: string, roles: string[]): Record<string, string>;
}

export async function connectCouch(cfg: Config): Promise<Couch> {
  const auth = "Basic " + Buffer.from(`${cfg.couchAdminUser}:${cfg.couchAdminPassword}`).toString("base64");

  async function request<T>(method: string, path: string, body?: unknown, ok = [200, 201, 202]): Promise<T> {
    const r = await fetch(cfg.couchUrl + path, {
      method,
      headers: { authorization: auth, "content-type": "application/json", accept: "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await r.text();
    let json: unknown = text;
    try {
      json = JSON.parse(text);
    } catch {
      /* not json */
    }
    if (!ok.includes(r.status)) throw new CouchError(r.status, json, `CouchDB ${method} ${path.split("?")[0]} -> ${r.status}`);
    return json as T;
  }

  async function get<T>(path: string): Promise<T | null> {
    try {
      return await request<T>("GET", path);
    } catch (e) {
      if (e instanceof CouchError && e.status === 404) return null;
      throw e;
    }
  }

  // The proxy secret is read from CouchDB itself, so it exists in exactly one place.
  const secret = await request<string>("GET", "/_node/_local/_config/chttpd_auth/secret");
  const proxyHeaders = (name: string, roles: string[]) => {
    if (roles.includes("_admin")) throw new Error("refusing to forward the _admin role");
    return {
      "X-Auth-CouchDB-UserName": name,
      "X-Auth-CouchDB-Roles": roles.join(","),
      "X-Auth-CouchDB-Token": createHmac("sha256", secret).update(name).digest("hex"),
    };
  };

  // Fail at startup, with an explanation, if proxy authentication is not enabled.
  const probe = await fetch(cfg.couchUrl + "/_session", { headers: proxyHeaders("tt_probe", ["probe"]) });
  const session = (await probe.json().catch(() => ({}))) as { userCtx?: { name?: string } };
  if (session.userCtx?.name !== "tt_probe") {
    throw new Error(
      "CouchDB proxy authentication is not enabled. Set [chttpd_auth] proxy_use_secret = true and add " +
        "{chttpd_auth, proxy_authentication_handler} to [chttpd] authentication_handlers, then restart CouchDB. " +
        "See docs/couchdb.md.",
    );
  }

  return { url: cfg.couchUrl, request, get, proxyHeaders };
}
