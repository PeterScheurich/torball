// What an admin sets for this installation in the app: who runs it, how it sends mail, its address.
// One document in the system database. Nothing of this belongs into the program or its configuration
// file: whoever installs the app themselves fills it in on the page "Einstellungen".
import { createGzip } from "node:zlib";
import { Readable } from "node:stream";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { backupLines, backupFileName } from "./backup.ts";
import type { Config } from "./config.ts";
import { CouchError, type Couch } from "./couch.ts";
import { HttpError } from "./errors.ts";
import { mailProblem, sendMail } from "./mail.ts";
import type { Store, UserDoc } from "./store.ts";

export const MAIL_SECURITY = ["starttls", "tls", "none"] as const;

export interface Settings {
  operatorName?: string;
  /** Postal address, one line per line. */
  operatorAddress?: string;
  operatorEmail?: string;
  operatorPhone?: string;
  /** The data protection authority in charge. */
  operatorAuthority?: string;
  /** How long server logs (with IP addresses) are kept. */
  logDays?: number;
  /** The legal texts have been checked; until then the pages say that they are a draft. */
  textsChecked?: boolean;
  /** Address of the app as people reach it, for links in mails. */
  publicUrl?: string;
  mailOn?: boolean;
  mailHost?: string;
  mailPort?: number;
  mailSecurity?: (typeof MAIL_SECURITY)[number];
  mailUser?: string;
  /** Never sent to a browser. */
  mailPassword?: string;
  mailFrom?: string;
}

interface SettingsDoc {
  _id: string;
  _rev?: string;
  docType: "settings";
  value: Settings;
}
const ID = "settings:site";

const EMAIL = /^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/;
const text = (max: number, lines = false) => (v: unknown) =>
  // eslint-disable-next-line no-control-regex
  typeof v === "string" && v.length <= max && !(lines ? /[\x00-\x09\x0b\x0c\x0e-\x1f]/ : /[\x00-\x1f]/).test(v) ? v.trim() : undefined;
const matching = (max: number, pattern: RegExp) => (v: unknown) => {
  const s = text(max)(v);
  return s !== undefined && pattern.test(s) ? s : undefined;
};
const whole = (min: number, max: number) => (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : undefined);
const flag = (v: unknown) => (typeof v === "boolean" ? v : undefined);

/** Checks one value; undefined means it is not valid. */
const FIELDS: { [K in keyof Required<Settings>]: (v: unknown) => Settings[K] } = {
  operatorName: text(200),
  operatorAddress: text(500, true),
  operatorEmail: matching(200, EMAIL),
  operatorPhone: text(60),
  operatorAuthority: text(300),
  logDays: whole(1, 3650),
  textsChecked: flag,
  publicUrl: (v) => {
    try {
      const url = new URL(String(v).trim());
      return /^https?:$/.test(url.protocol) && !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash ? url.origin : undefined;
    } catch {
      return undefined;
    }
  },
  mailOn: flag,
  mailHost: matching(200, /^[a-zA-Z0-9.:-]+$/),
  mailPort: whole(1, 65535),
  mailSecurity: (v) => MAIL_SECURITY.find((x) => x === v),
  mailUser: text(200),
  mailPassword: (v) => (typeof v === "string" && v.length <= 500 ? v : undefined),
  mailFrom: matching(200, EMAIL),
};

const CONNECTION = ["mailHost", "mailPort", "mailSecurity", "mailUser"] as const;

/** The change as it is stored, or null if something in it is unknown or not valid. An empty value clears a field. */
export function applyChange(old: Settings, change: unknown): Settings | null {
  if (!change || typeof change !== "object" || Array.isArray(change)) return null;
  const next: Record<string, unknown> = { ...old };
  for (const [key, value] of Object.entries(change)) {
    if (!Object.hasOwn(FIELDS, key)) return null;
    if (value === null || value === "") delete next[key];
    else {
      const clean = FIELDS[key as keyof Settings](value);
      if (clean === undefined) return null;
      next[key] = clean;
    }
  }
  // The stored mail password goes only to the server it was entered for (security review 2026-12-17):
  // whoever changes where mail goes, or how, enters it again.
  if (!Object.hasOwn(change, "mailPassword") && CONNECTION.some((k) => next[k] !== old[k])) delete next.mailPassword;
  return next as Settings;
}

/** Mail goes out only with a server, a sender and the address of the app: links in mails must never depend on a request. */
export const mailComplete = (s: Settings) => !!(s.mailHost && s.mailFrom && s.publicUrl);

/** The settings as they apply. The address may also come from the configuration (set when installing). */
export async function readSettings(store: Store, cfg: Config): Promise<Settings> {
  const value = (await store.get<SettingsDoc>(ID))?.value ?? {};
  return value.publicUrl || !cfg.publicUrl ? value : { ...value, publicUrl: cfg.publicUrl };
}

interface Ctx {
  cfg: Config;
  couch: Couch;
  store: Store;
  requireUser(req: FastifyRequest): Promise<UserDoc>;
  confirmPassword(me: UserDoc, password: unknown): Promise<void>;
  sensitive: { rateLimit: { max: number; timeWindow: string } };
}

export function registerSettings(app: FastifyInstance, { cfg, couch, store, requireUser, confirmPassword, sensitive }: Ctx) {
  async function requireAdmin(req: FastifyRequest) {
    const me = await requireUser(req);
    if (me.globalRole !== "admin") throw new HttpError(403, "Only an admin");
    return me;
  }
  const shown = ({ mailPassword, ...rest }: Settings) => ({ ...rest, mailPasswordSet: !!mailPassword }); // geheimnis-pruefung: erlaubt (Typangabe)

  /** For the legal notice and the privacy page, also without signing in. */
  app.get("/api/operator", async () => {
    const s = await readSettings(store, cfg);
    return {
      name: s.operatorName,
      address: (s.operatorAddress ?? "").split("\n").map((x) => x.trim()).filter(Boolean),
      email: s.operatorEmail,
      phone: s.operatorPhone,
      logDays: s.logDays,
      authority: s.operatorAuthority,
      checked: !!s.textsChecked,
      mail: !!s.mailOn,
      https: cfg.cookieSecure,
    };
  });

  app.get("/api/settings", async (req) => {
    await requireAdmin(req);
    return shown(await readSettings(store, cfg));
  });

  /** Only the changed fields; the others stay. */
  app.put("/api/settings", async (req) => {
    await requireAdmin(req);
    for (let i = 0; i < 5; i++) {
      const old = await store.get<SettingsDoc>(ID);
      const value = applyChange(old?.value ?? {}, req.body);
      if (!value) throw new HttpError(400, "The setting is not valid");
      const effective = { ...value, publicUrl: value.publicUrl ?? cfg.publicUrl };
      if (value.mailOn && !mailComplete(effective)) throw new HttpError(409, "Mail needs a server, a sender and the address of the app");
      try {
        await store.put<SettingsDoc>({ ...(old ?? { _id: ID, docType: "settings" }), value });
        return shown(effective);
      } catch (e) {
        if (!(e instanceof CouchError && e.status === 409)) throw e;
      }
    }
    throw new Error("settings document keeps changing");
  });

  /** A real mail to the admin's own address, also before mail is switched on. */
  app.post("/api/settings/mail-test", { config: sensitive }, async (req) => {
    const me = await requireAdmin(req);
    const s = await readSettings(store, cfg);
    if (!s.mailHost || !s.mailFrom) throw new HttpError(409, "Mail needs a server, a sender and the address of the app");
    try {
      await sendMail(s, me.email, "Testmail von Torball-Turniere", `Hallo ${me.name},\n\nder Mailversand funktioniert.\n`);
    } catch (e) {
      app.log.warn({ err: e }, "test mail failed");
      throw new HttpError(409, mailProblem(e));
    }
    return { to: me.email };
  });

  /** Everything in one file. It holds password hashes and the mail password, so it asks for the password again. */
  app.post("/api/settings/backup", { config: sensitive }, async (req, reply) => {
    const me = await requireAdmin(req);
    await confirmPassword(me, (req.body as { password?: unknown } | undefined)?.password);
    const source = Readable.from(backupLines(couch, cfg.dbPrefix));
    const gzip = createGzip();
    // A broken source must break the download too, not end it as if it were complete.
    source.on("error", (err) => gzip.destroy(err));
    return reply
      .type("application/gzip")
      .header("cache-control", "no-store")
      .header("content-disposition", `attachment; filename="${backupFileName()}"`)
      .send(source.pipe(gzip));
  });
}
