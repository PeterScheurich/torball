// Accounts: sign-in with cooldown, invitations, password reset, password change, user list.
//
// Rules that must hold (each one comes from a real finding):
// - A one-time link carries its token in the URL FRAGMENT (#t=...), which the browser never sends -
//   so it can end up in no server or proxy log. The API takes the token in the body.
// - Only an admin gets a reset link in the response (installations without mail). A manager who
//   could read it could take over the account.
// - Accepting a link or changing the password ends the account's other sessions.
// - The cooldown counts on the account, not per IP: a whole venue shares one IP behind NAT.
// - Rights for other people (role, lock, reset, two-factor off, invitations above "user") need the
//   acting person's password: a session alone must not be enough to hand out rights.
import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { cleanLook } from "@tt/shared";
import type { Config } from "./config.ts";
import { HttpError } from "./errors.ts";
import {
  burnTime,
  checkPassword,
  cookieName,
  cooldownMinutes,
  currentSessionId,
  hashPassword,
  listedUser,
  ownUser,
  passwordProblem,
  startSession,
} from "./auth.ts";
import { CHANGES, createMailer } from "./mail.ts";
import { readSettings } from "./settings.ts";
import { EMAIL_HOURS, INVITE_DAYS, RESET_MINUTES, newToken, tokenLink } from "./tokens.ts";
import { checkTotp, newTotpSecret, totpUri } from "./totp.ts";
import { sha256, type GlobalRole, type Store, type TokenDoc, type UserDoc } from "./store.ts";

/**
 * Deliberately loose: a whole venue shares one address behind NAT, and a strict limit would lock it
 * out - sixty sign-ins a minute are plenty there. Guessing passwords is slowed down on the account itself
 * (cooldown), and the computing time of all checks together is capped in auth.ts (gate.ts).
 */
const LOGIN_LIMIT = { rateLimit: { max: 60, timeWindow: "1 minute" } };
const DEVICE_TRIES = 5;
const KEEP_DEVICES = 10;
const CONFIRM_TRIES = 5;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

interface Ctx {
  cfg: Config;
  store: Store;
  requireUser: (req: FastifyRequest) => Promise<UserDoc>;
  sensitive: { rateLimit: { max: number; timeWindow: string } };
}

export function registerAccounts(app: FastifyInstance, { cfg, store, requireUser, sensitive }: Ctx) {
  const { send, notify } = createMailer(store, cfg, app.log);

  /** One wrong password or code. Both count together, otherwise codes could be tried without end. */
  const countFailure = (id: string) =>
    store.updateUser(id, (u) => {
      const failed = (u.failedLogins ?? 0) + 1;
      const wait = cooldownMinutes(failed);
      return { ...u, failedLogins: failed, ...(wait ? { cooldownUntil: new Date(Date.now() + wait * 60_000).toISOString() } : {}) };
    });

  const coolingDown = (u: UserDoc | null) => !!u?.cooldownUntil && Date.parse(u.cooldownUntil) > Date.now();

  /** Accepts a code and marks it as used in one step, so the same code never works twice. */
  async function useCode(user: UserDoc, code: string, device?: string) {
    let ok = false;
    await store.updateUser(user._id, (u) => {
      const step = u.totp ? checkTotp(u.totp.secret, code, u.totp.lastStep) : null;
      ok = step !== null;
      return ok ? { ...u, totp: { secret: u.totp!.secret, lastStep: step! } } : null;
    });
    if (!ok) await (device ? deviceFailure(user._id, device) : countFailure(user._id));
    return ok;
  }

  /** The hash of this device's cookie, if the account knows it. */
  function knownDevice(req: FastifyRequest, user: UserDoc | null) {
    const token = req.cookies[cookieName("tt_device", false)];
    if (!user || !token) return undefined;
    const hash = sha256(token);
    return user.devices?.some((d) => d.hash === hash) ? hash : undefined;
  }

  /** A wrong try on a known device counts there; after DEVICE_TRIES it is a stranger's device again. */
  const deviceFailure = (id: string, hash: string) =>
    store.updateUser(id, (u) => ({
      ...u,
      devices: (u.devices ?? []).flatMap((d) => (d.hash !== hash ? [d] : (d.failed ?? 0) + 1 >= DEVICE_TRIES ? [] : [{ ...d, failed: (d.failed ?? 0) + 1 }])),
    }));

  /** After a successful sign-in: this device is known from now on (the newest KEEP_DEVICES). */
  async function rememberDevice(reply: FastifyReply, user: UserDoc, known: string | undefined) {
    const token = known ? undefined : randomBytes(32).toString("base64url");
    const hash = known ?? sha256(token!);
    const seen = new Date().toISOString();
    await store.updateUser(user._id, (u) => ({
      ...u,
      devices: [{ hash, seen }, ...(u.devices ?? []).filter((d) => d.hash !== hash)].slice(0, KEEP_DEVICES),
    }));
    // Only sent when signing in, never readable by a script, kept a year.
    if (token) reply.setCookie(cookieName("tt_device", false), token, { path: "/api/login", httpOnly: true, sameSite: "strict", secure: cfg.cookieSecure, maxAge: 365 * 24 * 60 * 60 });
  }

  /** Sensitive changes to the own account ask for the password again. Wrong ones count like at sign-in. */
  /**
   * A signed-in person confirms an action with the password. The cooldown of the account does not apply:
   * strangers cause it, and it must not stop the person in a session of their own. Wrong tries count here
   * instead, atomically; at five every session of the account ends (whoever guesses has to sign in again).
   */
  async function confirmPassword(me: UserDoc, password: unknown) {
    if (await checkPassword(me, String(password ?? ""))) {
      if (me.wrongConfirms) await store.updateUser(me._id, ({ wrongConfirms: _w, ...rest }) => rest);
      return;
    }
    let wrong = 0;
    await store.updateUser(me._id, (u) => {
      wrong = (u.wrongConfirms ?? 0) + 1;
      if (wrong < CONFIRM_TRIES) return { ...u, wrongConfirms: wrong };
      const { wrongConfirms: _w, ...rest } = u;
      return rest;
    });
    if (wrong >= CONFIRM_TRIES) await store.endSessionsOf(me._id);
    throw new HttpError(403, "The current password is wrong");
  }

  /**
   * Rights for OTHER people - role, lock, reset, two-factor off, invitations above "user" - need the
   * admin's (or manager's) own password: code that runs in their session must not hand out rights
   * (security review 2026-12-17). A missing password is a forgotten field, not a guess, and does not count.
   */
  async function confirmedForOthers(me: UserDoc, password: unknown) {
    if (typeof password !== "string" || password === "") throw new HttpError(403, "Please confirm with your password");
    await confirmPassword(me, password);
  }

  async function validToken(token: unknown) {
    if (typeof token !== "string" || token.length < 20) return null;
    const doc = await store.get<TokenDoc>(`token:${sha256(token)}`);
    if (!doc || Date.parse(doc.expiresAt) < Date.now()) return null;
    const user = await store.get<UserDoc>(doc.userId);
    if (!user || user.locked) return null;
    return { doc, user };
  }

  /** A link shown in the app may use the address this person has open; a mailed one never depends on it (settings.ts). */
  const link = async (req: FastifyRequest, token: string) => tokenLink((await readSettings(store, cfg)).publicUrl ?? `${req.protocol}://${req.host}`, token);

  /** Managers see themselves and the accounts they invited (privacy); admins see everyone. */
  const sees = (me: UserDoc, other: UserDoc) => me.globalRole === "admin" || other._id === me._id || other.invitedBy === me._id;

  async function requireStaff(req: FastifyRequest) {
    const me = await requireUser(req);
    if (me.globalRole !== "admin" && me.globalRole !== "manager") throw new HttpError(403, "Only admins and managers");
    return me;
  }

  // ---------- sign-in ----------

  app.post("/api/login", { config: LOGIN_LIMIT }, async (req, reply) => {
    const b = (req.body ?? {}) as { email?: string; password?: string; code?: string; keep?: unknown };
    const user = await store.userByEmail(String(b.email ?? ""));
    const known = knownDevice(req, user);
    // During the cooldown the password is not checked at all, the answer stays the same and takes
    // the same time - nothing tells whether the address exists. A device that signed in before is
    // not held up by what strangers caused.
    if (!known && coolingDown(user)) {
      await burnTime();
      throw new HttpError(401, "E-mail or password is wrong");
    }
    if (!(await checkPassword(user, String(b.password ?? "")))) {
      if (user) await (known ? deviceFailure(user._id, known) : countFailure(user._id));
      throw new HttpError(401, "E-mail or password is wrong");
    }
    if (user!.totp) {
      // Not a failure and not a success either: the counter stays as it is.
      if (!b.code) return { needsCode: true };
      if (!(await useCode(user!, String(b.code), known))) throw new HttpError(401, "The code is wrong or was used already");
    }
    const fresh = await store.updateUser(user!._id, (u) => {
      if (!u.failedLogins && !u.cooldownUntil) return null;
      const { failedLogins: _f, cooldownUntil: _c, ...rest } = u;
      return rest;
    });
    await startSession(store, reply, { userId: user!._id }, cfg.cookieSecure, !!b.keep);
    await rememberDevice(reply, user!, known);
    return ownUser(fresh ?? user!);
  });

  // ---------- invitations and the user list ----------

  app.get("/api/users", async (req) => {
    const me = await requireStaff(req);
    const all = await store.findAll<UserDoc>({ docType: "user" });
    return all.filter((u) => sees(me, u)).map(listedUser).sort((a, b) => a.name.localeCompare(b.name));
  });

  app.post("/api/users", { config: sensitive }, async (req, reply) => {
    const me = await requireStaff(req);
    const b = (req.body ?? {}) as { email?: string; name?: string; globalRole?: string; password?: unknown };
    const email = String(b.email ?? "").trim().toLowerCase();
    const name = String(b.name ?? "").trim();
    if (!name || !EMAIL.test(email)) throw new HttpError(400, "Name and a valid e-mail address are required");
    const role = (b.globalRole ?? "user") as GlobalRole;
    if (!["user", "manager", "admin"].includes(role)) throw new HttpError(400, "Unknown role");
    // A manager may invite users and managers, never an admin.
    if (role === "admin" && me.globalRole !== "admin") throw new HttpError(403, "Only an admin can invite an admin");
    if (role !== "user") await confirmedForOthers(me, b.password);
    if (await store.userByEmail(email)) throw new HttpError(409, "An account with this e-mail address exists already");
    const user = await store.put<UserDoc>({
      _id: `user:${crypto.randomUUID()}`,
      docType: "user",
      email,
      name,
      globalRole: role,
      invitedBy: me._id,
      createdAt: new Date().toISOString(),
    });
    const url = await link(req, await newToken(store, "invite", user._id));
    const mailed = await send(
      email,
      "Einladung zu Torball-Turniere",
      `Hallo ${name},\n\n${me.name} hat dich zu Torball-Turniere eingeladen. Über diesen Link legst du dein Passwort fest (gültig ${INVITE_DAYS} Tage):\n\n${url}\n`,
    );
    reply.code(201);
    // Without mail the inviting person passes the link on; they chose the address themselves.
    return { user: listedUser(user), mailed, ...(mailed ? {} : { link: url }) };
  });

  app.post("/api/users/:id/invite-again", { config: sensitive }, async (req) => {
    const me = await requireStaff(req);
    const user = await store.get<UserDoc>((req.params as { id: string }).id);
    if (!user || user.docType !== "user" || !sees(me, user)) throw new HttpError(404, "Not found");
    if (user.passwordHash) throw new HttpError(409, "The account is already active");
    const url = await link(req, await newToken(store, "invite", user._id));
    const mailed = await send(user.email, "Einladung zu Torball-Turniere", `Hallo ${user.name},\n\nhier ist dein neuer Einladungslink:\n\n${url}\n`);
    return { mailed, ...(mailed ? {} : { link: url }) };
  });

  app.put("/api/users/:id", async (req) => {
    const me = await requireUser(req);
    if (me.globalRole !== "admin") throw new HttpError(403, "Only an admin");
    const id = (req.params as { id: string }).id;
    const b = (req.body ?? {}) as { globalRole?: string; locked?: boolean; password?: unknown };
    if (id === me._id) throw new HttpError(409, "Your own role and lock are changed by another admin");
    if (b.globalRole !== undefined && !["user", "manager", "admin"].includes(b.globalRole)) throw new HttpError(400, "Unknown role");
    await confirmedForOthers(me, b.password);
    let newRole = false;
    const updated = await store.updateUser(id, (u) => {
      newRole = u.docType === "user" && !!b.globalRole && b.globalRole !== u.globalRole;
      return u.docType !== "user"
        ? null
        : {
            ...u,
            ...(b.globalRole ? { globalRole: b.globalRole as GlobalRole } : {}),
            ...(typeof b.locked === "boolean" ? { locked: b.locked } : {}),
          };
    });
    if (!updated || updated.docType !== "user") throw new HttpError(404, "Not found");
    if (b.locked) await store.endSessionsOf(id);
    if (newRole) await notify(id, "role", false);
    return listedUser(updated);
  });

  /** For people who lost their authenticator app. */
  app.delete("/api/users/:id/totp", { config: sensitive }, async (req) => {
    const me = await requireUser(req);
    if (me.globalRole !== "admin") throw new HttpError(403, "Only an admin");
    const id = (req.params as { id: string }).id;
    if (id === me._id) throw new HttpError(409, "Switch off your own two-factor sign-in under your account");
    await confirmedForOthers(me, (req.body as { password?: unknown } | undefined)?.password);
    const updated = await store.updateUser(id, (u) => {
      if (u.docType !== "user") return null;
      const { totp: _t, totpPending: _p, ...rest } = u;
      return rest;
    });
    if (!updated || updated.docType !== "user") throw new HttpError(404, "Not found");
    await notify(id, "totpOff", false);
    return listedUser(updated);
  });

  // ---------- password reset ----------

  app.post("/api/users/:id/reset", { config: sensitive }, async (req) => {
    const me = await requireUser(req);
    if (me.globalRole !== "admin") throw new HttpError(403, "Only an admin");
    await confirmedForOthers(me, (req.body as { password?: unknown } | undefined)?.password);
    const user = await store.get<UserDoc>((req.params as { id: string }).id);
    if (!user || user.docType !== "user" || !user.passwordHash) throw new HttpError(404, "Not found");
    const url = await link(req, await newToken(store, "reset", user._id));
    await notify(user._id, "reset", false);
    const mailed = await send(
      user.email,
      "Passwort zurücksetzen",
      `Hallo ${user.name},\n\nein Administrator hat das Zurücksetzen deines Passworts ausgelöst. Neues Passwort festlegen (gültig ${RESET_MINUTES} Minuten):\n\n${url}\n\nWarst du das nicht? Dann melde dich bei der Turnierleitung.\n`,
    );
    return { mailed, ...(mailed ? {} : { link: url }) };
  });

  app.post("/api/password/forgot", { config: sensitive }, async (req) => {
    const b = (req.body ?? {}) as { email?: string };
    const user = await store.userByEmail(String(b.email ?? ""));
    const mailOn = !!(await readSettings(store, cfg)).mailOn;
    // Same answer either way - the form must not tell whether an address is registered. That holds for
    // the time as well: the link and the mail are made after the answer, a slow mail server would
    // otherwise show which addresses have an account (security review 2026-12-17).
    if (user?.passwordHash && !user.locked && mailOn) {
      const origin = await link(req, "");
      void (async () => {
        const url = origin + (await newToken(store, "reset", user._id));
        await send(
          user.email,
          "Passwort zurücksetzen",
          `Hallo ${user.name},\n\nüber diesen Link legst du ein neues Passwort fest (gültig ${RESET_MINUTES} Minuten):\n\n${url}\n\nWarst du das nicht? Dann kannst du diese Mail ignorieren.\n`,
        );
      })().catch((err) => req.log.error({ err }, "reset link could not be made"));
    }
    return { ok: true, mailAvailable: mailOn };
  });

  // ---------- one-time links ----------

  app.post("/api/token/check", { config: sensitive }, async (req) => {
    const found = await validToken((req.body as { token?: unknown } | undefined)?.token);
    if (!found || (found.doc.kind === "email" && !found.user.pendingEmail)) throw new HttpError(404, "The link is invalid or has expired");
    const email = found.doc.kind === "email" ? found.user.pendingEmail! : found.user.email;
    return { kind: found.doc.kind, name: found.user.name, email };
  });

  app.post("/api/token/use", { config: sensitive }, async (req, reply) => {
    const b = (req.body ?? {}) as { token?: unknown; password?: string };
    const found = await validToken(b.token);
    // A link for a new e-mail address never sets a password.
    if (!found || found.doc.kind === "email") throw new HttpError(404, "The link is invalid or has expired");
    const password = String(b.password ?? "");
    const problem = passwordProblem(password, found.user);
    if (problem) throw new HttpError(400, problem);
    // Consume first: a second use of the same link must fail even if both arrive together.
    await store.remove(found.doc._id, found.doc._rev!);
    const hash = await hashPassword(password);
    const user = await store.updateUser(found.user._id, (u) => {
      // A new password through a link: possibly somebody else got in, so no device is known any more.
      const { failedLogins: _f, cooldownUntil: _c, devices: _d, wrongConfirms: _w, ...rest } = u;
      return { ...rest, passwordHash: hash };
    });
    await store.endSessionsOf(found.user._id);
    if (found.doc.kind === "reset") await notify(found.user._id, "password", false);
    // The link replaces the password, not the second factor: those people sign in as usual.
    if (user!.totp) return { needsLogin: true };
    await startSession(store, reply, { userId: found.user._id }, cfg.cookieSecure);
    return ownUser((await store.get<UserDoc>(found.user._id))!);
  });

  // ---------- own account ----------

  /** The own name, and the address to sign in with (that one only with the password). */
  app.put("/api/me", { config: sensitive }, async (req) => {
    const me = await requireUser(req);
    const b = (req.body ?? {}) as { name?: unknown; email?: unknown; password?: unknown };
    const name = b.name === undefined ? me.name : String(b.name).trim().slice(0, 120);
    const email = b.email === undefined ? me.email : String(b.email).trim().toLowerCase();
    if (!name || (email !== me.email && !EMAIL.test(email))) throw new HttpError(400, "Name and a valid e-mail address are required");
    if (email !== me.email) {
      await confirmPassword(me, b.password);
      if (await store.userByEmail(email)) throw new HttpError(409, "An account with this e-mail address exists already");
    }
    // With mail the new address counts only once a link sent there is opened (security review
    // 2026-12-17): a typo would otherwise cut the person off from every later mail, a new password
    // included. Without mail there is no way to check it, so it counts at once as before.
    const confirm = email !== me.email && !!(await readSettings(store, cfg)).mailOn;
    const user = await store.updateUser(me._id, (u) => (confirm ? { ...u, name, pendingEmail: email } : { ...u, name, email }));
    if (confirm) {
      const url = await link(req, await newToken(store, "email", me._id));
      await send(
        email,
        "Neue E-Mail-Adresse bestätigen",
        `Hallo ${name},\n\nbitte bestätige, dass du dich ab jetzt mit dieser Adresse anmelden möchtest (gültig ${EMAIL_HOURS} Stunden):\n\n${url}\n\nWarst du das nicht? Dann kannst du diese Mail ignorieren, es ändert sich nichts.\n`,
      );
    } else if (email !== me.email) await emailChanged(me._id, me.email, name);
    return ownUser(user!);
  });

  /** Tells the person - in the app and at the address used until now - that the address changed. */
  async function emailChanged(userId: string, oldEmail: string, name: string) {
    await notify(userId, "email", true);
    // The old address hears of it too: if it was somebody else, only that mail reaches the owner.
    const [subject, text] = CHANGES.email;
    await send(oldEmail, subject, `Hallo ${name},\n\n${text}\n\nWarst du das nicht? Dann melde dich bitte gleich bei einem Administrator.\n`);
  }

  /** The link sent to a new address: from now on that one signs in. */
  app.post("/api/token/email", { config: sensitive }, async (req) => {
    const found = await validToken((req.body as { token?: unknown } | undefined)?.token);
    const next = found?.user.pendingEmail;
    if (!found || found.doc.kind !== "email" || !next) throw new HttpError(404, "The link is invalid or has expired");
    await store.remove(found.doc._id, found.doc._rev!);
    if (await store.userByEmail(next)) throw new HttpError(409, "An account with this e-mail address exists already");
    await store.updateUser(found.user._id, ({ pendingEmail: _p, ...u }) => ({ ...u, email: next }));
    await emailChanged(found.user._id, found.user.email, found.user.name);
    return { ok: true, email: next };
  });

  app.post("/api/me/password", { config: sensitive }, async (req) => {
    const me = await requireUser(req);
    const b = (req.body ?? {}) as { current?: string; next?: string };
    await confirmPassword(me, b.current);
    const next = String(b.next ?? "");
    const problem = passwordProblem(next, me);
    if (problem) throw new HttpError(400, problem);
    const hash = await hashPassword(next);
    await store.updateUser(me._id, (u) => ({ ...u, passwordHash: hash }));
    await store.endSessionsOf(me._id, currentSessionId(req));
    await notify(me._id, "password", true);
    return { ok: true };
  });

  /** Two-factor sign-in: get a key, then confirm it with a first code. Nothing changes before that. */
  app.post("/api/me/totp", { config: sensitive }, async (req) => {
    const me = await requireUser(req);
    if (me.totp) throw new HttpError(409, "Two-factor sign-in is already on");
    await confirmPassword(me, (req.body as { password?: unknown } | undefined)?.password);
    const secret = newTotpSecret();
    await store.updateUser(me._id, (u) => (u.totp ? null : { ...u, totpPending: secret }));
    return { secret, uri: totpUri(secret, me.email) };
  });

  app.post("/api/me/totp/confirm", { config: sensitive }, async (req) => {
    const me = await requireUser(req);
    const code = String((req.body as { code?: unknown } | undefined)?.code ?? "");
    let on = false;
    await store.updateUser(me._id, (u) => {
      const step = !u.totp && u.totpPending ? checkTotp(u.totpPending, code) : null;
      on = step !== null;
      if (!on) return null;
      const { totpPending, ...rest } = u;
      return { ...rest, totp: { secret: totpPending!, lastStep: step! } };
    });
    if (!on) throw new HttpError(400, "The code is wrong or was used already");
    await store.endSessionsOf(me._id, currentSessionId(req));
    await notify(me._id, "totpOn", true);
    return { ok: true };
  });

  app.post("/api/me/totp/off", { config: sensitive }, async (req) => {
    const me = await requireUser(req);
    const b = (req.body ?? {}) as { password?: unknown; code?: unknown };
    if (!me.totp) throw new HttpError(409, "Two-factor sign-in is not on");
    await confirmPassword(me, b.password);
    if (!(await useCode(me, String(b.code ?? "")))) throw new HttpError(403, "The code is wrong or was used already");
    await store.updateUser(me._id, (u) => {
      const { totp: _t, ...rest } = u;
      return rest;
    });
    await notify(me._id, "totpOff", true);
    return { ok: true };
  });

  app.put("/api/me/look", async (req) => {
    const me = await requireUser(req);
    const look = cleanLook(req.body);
    await store.updateUser(me._id, (u) => ({ ...u, look }));
    return { ok: true };
  });

  app.post("/api/me/notices/seen", async (req) => {
    const me = await requireUser(req);
    await store.updateUser(me._id, (u) => ({ ...u, notices: (u.notices ?? []).map((n) => ({ ...n, seen: true })) }));
    return { ok: true };
  });

  return { confirmPassword };
}
