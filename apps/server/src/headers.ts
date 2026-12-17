// Security headers for everything this server sends, the web app included. No script policy here: the
// app loads nothing from other servers, and a wrong policy breaks pages without anybody noticing.
import type { FastifyInstance } from "fastify";
import type { Config } from "./config.ts";

export function registerHeaders(app: FastifyInstance, cfg: Config) {
  const headers = {
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "content-security-policy": "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
    "referrer-policy": "strict-origin-when-cross-origin",
    // Made-up tournaments do not belong in a search engine.
    ...(cfg.demo ? { "x-robots-tag": "noindex" } : {}),
    // Without includeSubDomains: other services may share the domain.
    ...(cfg.cookieSecure ? { "strict-transport-security": "max-age=15552000" } : {}),
  };
  // What comes out of a tournament database is data, never a page: even if something got in that a
  // browser would render, it runs no script and has no access to this address (security review 2026-12-17).
  const data = { ...headers, "content-security-policy": "default-src 'none'; frame-ancestors 'none'; sandbox" };
  app.addHook("onSend", async (req, reply) => void reply.headers(req.url.startsWith("/db/") ? data : headers));
}
