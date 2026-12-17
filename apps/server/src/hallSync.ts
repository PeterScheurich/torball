// The hall server's live replication with the central server, run inside the app process (it runs
// in the hall anyway). PouchDB is only used as a replication engine between two HTTP endpoints: the
// local CouchDB (as admin) and the central server's /db proxy (with the hall server's token).
import PouchDB from "pouchdb-core";
import httpAdapter from "pouchdb-adapter-http";
import replication from "pouchdb-replication";
import type { FastifyBaseLogger } from "fastify";
import { tournamentDbName } from "@tt/shared";
import type { Config } from "./config.ts";

PouchDB.plugin(httpAdapter).plugin(replication);

// Only tournament documents travel. Design documents never: each server writes its own validation,
// and the central server would refuse the hall's anyway.
const ONLY_DATA = { selector: { docType: { $exists: true } } };

/**
 * The selector above runs on the other side. What arrives here is written as administrator, who may
 * write design documents - a changed central server could replace this server's validation that way.
 * So this side drops every document whose id starts with "_" itself (security review 2026-12-17).
 */
export function onlyTournamentDocs(body: string): string {
  const payload = JSON.parse(body) as { docs?: unknown[] };
  if (!Array.isArray(payload.docs)) return body;
  const docs = payload.docs.filter((d) => {
    const id = (d as { _id?: unknown } | null)?._id;
    return typeof id === "string" && !id.startsWith("_");
  });
  return JSON.stringify({ ...payload, docs });
}

const DESIGN_PATH = /\/(_|%5F)design(\/|%2F)/i;

export interface SyncStatus {
  running: boolean;
  /** Connection to the central server worked at the last attempt. */
  connected: boolean;
  lastChange?: string;
  lastError?: string;
  pushed: number;
  pulled: number;
  refused: number;
}

type Link = { serverUrl: string; token: string };

export function createSyncManager(cfg: Config, log: FastifyBaseLogger) {
  const running = new Map<string, { cancel(): void; status: SyncStatus }>();

  const localDb = (id: string) =>
    new PouchDB(`${cfg.couchUrl}/${tournamentDbName(cfg.dbPrefix, id)}`, {
      auth: { username: cfg.couchAdminUser, password: cfg.couchAdminPassword },
      skip_setup: true,
      fetch: async (url: string | Request, opts?: RequestInit) => {
        const target = typeof url === "string" ? url : url.url;
        const method = (opts?.method ?? "GET").toUpperCase();
        if (method !== "GET" && method !== "HEAD" && DESIGN_PATH.test(target)) throw new Error("design documents are not replicated");
        if (method === "POST" && /\/_bulk_docs(\?|$)/.test(target) && typeof opts?.body === "string") opts = { ...opts, body: onlyTournamentDocs(opts.body) };
        return PouchDB.fetch(url, opts);
      },
    });

  function remoteDb(link: Link, remoteName: string, status?: SyncStatus) {
    return new PouchDB(`${link.serverUrl}/db/${remoteName}`, {
      skip_setup: true,
      fetch: async (url: string | Request, opts?: RequestInit) => {
        const headers = new Headers(opts?.headers);
        headers.set("authorization", `Bearer ${link.token}`);
        try {
          const r = await PouchDB.fetch(url, { ...opts, headers });
          if (status) status.connected = r.status < 500;
          return r;
        } catch (e) {
          if (status) status.connected = false;
          throw e;
        }
      },
    });
  }

  return {
    start(id: string, link: Link, remoteName: string) {
      if (running.has(id)) return;
      const status: SyncStatus = { running: true, connected: false, pushed: 0, pulled: 0, refused: 0 };
      const handle = localDb(id)
        .sync(remoteDb(link, remoteName, status), {
          live: true,
          retry: true,
          ...ONLY_DATA,
          back_off_function: (d: number) => Math.min(Math.max(d * 2, 2000), 30000),
        })
        .on("change", (info: { direction: "push" | "pull"; change: { docs_written: number } }) => {
          status.lastChange = new Date().toISOString();
          if (info.direction === "push") status.pushed += info.change.docs_written;
          else status.pulled += info.change.docs_written;
        })
        .on("denied", (err: { id?: string; reason?: string }) => {
          status.refused++;
          log.warn({ tournament: id, doc: err.id, reason: err.reason }, "hall sync: change refused");
        })
        .on("error", (err: Error) => {
          status.lastError = err.message;
          log.error({ tournament: id, err }, "hall sync stopped");
        });
      running.set(id, { cancel: () => handle.cancel(), status });
    },
    stop(id: string) {
      running.get(id)?.cancel();
      running.delete(id);
    },
    stopAll() {
      for (const r of running.values()) r.cancel();
      running.clear();
    },
    status: (id: string) => running.get(id)?.status,
    /** One complete push (used before giving a tournament back). Throws when unreachable. */
    async pushOnce(id: string, link: Link, remoteName: string) {
      const r = await localDb(id).replicate.to(remoteDb(link, remoteName), { ...ONLY_DATA, retry: false });
      return { written: r.docs_written, failures: r.doc_write_failures };
    },
  };
}
