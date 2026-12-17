import { isIP } from "node:net";

export interface Config {
  port: number;
  host: string;
  couchUrl: string;
  couchAdminUser: string;
  couchAdminPassword: string;
  dbPrefix: string;
  cookieSecure: boolean;
  setupCode?: string;
  /** Folder with the built web app; served by the server itself when set (single-process mode). */
  webDir?: string;
  /** Address of the app as people reach it, for links in mails. An admin can set another one in the app (settings.ts). */
  publicUrl?: string;
  /** An installation to try things out: the app says so on every page. */
  demo?: boolean;
  limits: Limits;
  /**
   * Who may say where a request came from (X-Forwarded-For). Default: every private network - works
   * behind any proxy, but any device in such a network can claim another address and so get past the
   * limits per address. With TRUST_PROXY only the own machine and the named proxy.
   */
  trustProxy: string[];
}

/**
 * How much one account can put on the server (security review 2026-12-17): without them one account
 * could fill the disk. Generous for real tournaments; each one can be set in the .env.
 */
export interface Limits {
  /** Tournaments an account created, the trash included. Admins have none. */
  tournamentsPerAccount: number;
  /** Documents in one tournament database; above it new entries are refused, removing still works. */
  tournamentDocs: number;
  /** Live data of one tournament database in bytes, same rule. */
  tournamentBytes: number;
  /** Hall servers linked to one account. */
  hallsPerAccount: number;
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const need = (k: string) => {
    const v = env[k];
    if (!v) throw new Error(`Missing setting ${k} (see apps/server/.env.example)`);
    return v;
  };
  const prefix = env.DB_PREFIX || "tt_";
  if (!/^[a-z][a-z0-9_]*_$/.test(prefix)) throw new Error("DB_PREFIX must be lowercase and end with _");
  return {
    port: Number(env.PORT || 3200),
    host: env.HOST || "127.0.0.1",
    couchUrl: need("COUCH_URL").replace(/\/$/, ""),
    couchAdminUser: need("COUCH_ADMIN_USER"),
    couchAdminPassword: need("COUCH_ADMIN_PASSWORD"),
    dbPrefix: prefix,
    cookieSecure: env.COOKIE_SECURE === "true",
    setupCode: env.SETUP_CODE || undefined,
    webDir: env.WEB_DIR || undefined,
    publicUrl: env.PUBLIC_URL?.replace(/\/$/, "") || undefined,
    demo: env.DEMO === "true",
    trustProxy: trustedProxies(env.TRUST_PROXY),
    limits: {
      tournamentsPerAccount: whole(env.LIMIT_TOURNAMENTS, 100),
      tournamentDocs: whole(env.LIMIT_TOURNAMENT_DOCS, 50_000),
      tournamentBytes: whole(env.LIMIT_TOURNAMENT_MB, 100) * 1024 * 1024,
      hallsPerAccount: whole(env.LIMIT_HALLS, 10),
    },
  };
}

/**
 * TRUST_PROXY: addresses or networks of the reverse proxy, separated by commas. Never "everybody": then
 * anyone could claim any address and get past every limit (security review 2026-12-17).
 */
function trustedProxies(value: string | undefined): string[] {
  if (!value?.trim()) return ["loopback", "linklocal", "uniquelocal"];
  const list = value.split(",").map((x) => x.trim()).filter(Boolean);
  for (const entry of list) {
    const [ip = "", bits, ...rest] = entry.split("/");
    const kind = isIP(ip);
    const max = kind === 4 ? 32 : 128;
    const width = bits === undefined ? max : Number(bits);
    if (!kind || rest.length > 0 || !Number.isInteger(width) || width < 8 || width > max) {
      throw new Error(`TRUST_PROXY: "${entry}" is no address or network of a proxy (example: 10.0.0.2 or 10.0.0.0/24)`); // geheimnis-pruefung: erlaubt (allgemeine Beispieladresse, kein echtes Netz)
    }
  }
  return ["loopback", ...list];
}

/** A whole number above 0 from the .env, else the default. */
function whole(value: string | undefined, fallback: number) {
  const n = Number(value);
  return value && Number.isInteger(n) && n > 0 ? n : fallback;
}
