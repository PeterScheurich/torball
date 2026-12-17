// Accounts and sessions. The app owns authentication (sessions, later 2FA and lockout); CouchDB only
// ever sees the result, forwarded with proxy authentication.
import { randomBytes, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import type { FastifyReply, FastifyRequest } from "fastify";
import { createGate } from "./gate.ts";
import { helperLinkId, sha256, type HelperLinkDoc, type HelperRole, type SessionDoc, type Store, type UserDoc } from "./store.ts";

let secureCookies = false;
/**
 * Behind HTTPS the cookies carry a prefix the browser enforces: "__Host-" can only be set by this exact
 * host over HTTPS for the whole path, so a neighbour page on the same domain cannot slip in a session
 * of its own (it could set a plain "tt_session" for the whole domain). Without HTTPS (local network)
 * the browser would refuse the prefix, so the plain name stays there.
 */
export function useSecureCookies(on: boolean) {
  secureCookies = on;
}
/** "__Host-" for cookies on the whole path, "__Secure-" for those on a narrower one. */
export const cookieName = (base: string, wholePath = true) => (secureCookies ? `${wholePath ? "__Host-" : "__Secure-"}${base}` : base);
const sessionCookie = () => cookieName("tt_session");
/** A session ends after 12 hours without activity. */
export const IDLE_MS = 12 * 60 * 60 * 1000;
const TOUCH_MS = 5 * 60 * 1000;
const HASH_ROUNDS = 12;
/**
 * Compared against when there is no account. Same cost as a real password, otherwise an unknown address
 * answers measurably faster (security review 2026-12-17: it was 10 against 12).
 */
export const dummyHash = bcrypt.hashSync("timing-equaliser", HASH_ROUNDS);
/** At most four checks at once, twenty more may wait (see gate.ts). */
const checks = createGate(4, 20);

export const MIN_PASSWORD = 12;
/** Only real classics, on purpose: a list that refuses good passphrases ("sommer ...") does more harm than good. */
const COMMON = ["passwort", "password", "geheim", "qwertz", "qwerty", "asdfgh", "123456", "letmein", "willkommen", "welcome", "admin"];

/** Length counts, not kinds of characters: those are hard to type and check with a screen reader. */
export function passwordProblem(pw: string, ctx: { name?: string; email?: string }): string | null {
  if (pw.length < MIN_PASSWORD) return `password needs at least ${MIN_PASSWORD} characters`;
  const lower = pw.toLowerCase();
  if (COMMON.some((x) => lower.includes(x))) return "password contains a very common sequence";
  const has = (text = "") => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((x) => x.length >= 4 && lower.includes(x));
  if (has(ctx.email?.split("@")[0])) return "password must not contain the e-mail address";
  if (has(ctx.name)) return "password must not contain the name";
  return null;
}

export const hashPassword = (pw: string) => checks(() => bcrypt.hash(pw, HASH_ROUNDS));

/** Spends the time of a password check without checking anything (no timing hint). */
export const burnTime = () => checks(() => bcrypt.compare("x", dummyHash));

/** Escalating cooldown after five failures: 1, 2, 4 ... minutes, at most 30. */
export function cooldownMinutes(failed: number) {
  return failed < 5 ? 0 : Math.min(30, 2 ** (failed - 5));
}

/** Compares in constant time and spends the same bcrypt time when the account does not exist. */
export async function checkPassword(user: UserDoc | null, pw: string) {
  const ok = await checks(() => bcrypt.compare(pw, user?.passwordHash ?? dummyHash));
  // Without a hash (invitation not yet accepted) the dummy comparison must never count.
  return !!user?.passwordHash && !user.locked && ok;
}

export function sameSecret(a: string, b: string) {
  const norm = (s: string) => Buffer.from(s.replace(/[-\s]/g, "").toUpperCase());
  const x = norm(a);
  const y = norm(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function startSession(
  store: Store,
  reply: FastifyReply,
  who: Pick<SessionDoc, "userId"> | Pick<SessionDoc, "helper">,
  secure: boolean,
  /** The device stays signed in when the browser is closed. The session still ends after IDLE_MS. */
  stay = "helper" in who,
) {
  const token = randomBytes(32).toString("base64url");
  await store.put<SessionDoc>({ ...who, _id: `session:${sha256(token)}`, docType: "session", lastSeen: new Date().toISOString() });
  const keep = stay ? { maxAge: 7 * 24 * 60 * 60 } : {};
  reply.setCookie(sessionCookie(), token, { path: "/", httpOnly: true, sameSite: "lax", secure, ...keep });
}

export async function endSession(store: Store, req: FastifyRequest, reply: FastifyReply) {
  const token = req.cookies[sessionCookie()];
  if (token) {
    const s = await store.get<SessionDoc>(`session:${sha256(token)}`);
    if (s?._rev) await store.remove(s._id, s._rev);
  }
  reply.clearCookie(sessionCookie(), { path: "/", secure: secureCookies });
}

export interface Helper {
  tournamentId: string;
  role: HelperRole;
  /** The name CouchDB sees, different per device. */
  name: string;
}
export type Who = { user: UserDoc; helper?: undefined } | { user?: undefined; helper: Helper };

async function resolve(store: Store, s: SessionDoc): Promise<Who | null> {
  if (s.helper) {
    const { tournamentId, role, codeHash } = s.helper;
    const link = await store.get<HelperLinkDoc>(helperLinkId(tournamentId, role));
    // Link deleted or replaced: the session ends with it.
    if (!link || sha256(link.code) !== codeHash) return null;
    return { helper: { tournamentId, role, name: `helper:${s._id.slice("session:".length, "session:".length + 12)}` } };
  }
  const user = s.userId ? await store.get<UserDoc>(s.userId) : null;
  return user && !user.locked ? { user } : null;
}

/** Resolves the session cookie, sliding the idle window. Null = not signed in. */
export async function whoIs(store: Store, req: FastifyRequest): Promise<Who | null> {
  const token = req.cookies[sessionCookie()];
  if (!token) return null;
  const s = await store.get<SessionDoc>(`session:${sha256(token)}`);
  if (!s) return null;
  const idle = Date.now() - Date.parse(s.lastSeen);
  if (idle > IDLE_MS) {
    if (s._rev) await store.remove(s._id, s._rev).catch(() => {});
    return null;
  }
  const who = await resolve(store, s);
  if (!who) return null;
  if (idle > TOUCH_MS) await store.put({ ...s, lastSeen: new Date().toISOString() }).catch(() => {});
  return who;
}

export const publicUser = (u: UserDoc) => ({ id: u._id, email: u.email, name: u.name, globalRole: u.globalRole, totp: !!u.totp });

/** For the person themself. */
export const ownUser = (u: UserDoc) => ({ ...publicUser(u), notices: u.notices ?? [], look: u.look, emailPending: u.pendingEmail });

/** For user lists: never hashes or counters. */
export const listedUser = (u: UserDoc) => ({ ...publicUser(u), active: !!u.passwordHash, locked: !!u.locked, invitedBy: u.invitedBy });

export const currentSessionId = (req: FastifyRequest) => {
  const token = req.cookies[sessionCookie()];
  return token ? `session:${sha256(token)}` : undefined;
};
