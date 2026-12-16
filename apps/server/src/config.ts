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
  };
}
