// Outgoing mail. The access data is set in the app (settings.ts), so every mail reads it afresh.
import nodemailer from "nodemailer";
import type { Config } from "./config.ts";
import { readSettings, type Settings } from "./settings.ts";
import type { AccountNotice, Store } from "./store.ts";

const PORTS = { starttls: 587, tls: 465, none: 25 };
const KEEP_NOTICES = 20;

/** Subject line and sentence of the mail about a change. The app has its own texts for its notices. */
export const CHANGES: Record<AccountNotice["kind"], [string, string]> = {
  password: ["Dein Passwort wurde geändert", "das Passwort deines Kontos wurde geändert."],
  totpOn: ["Zwei-Faktor-Anmeldung eingeschaltet", "für dein Konto ist jetzt die Zwei-Faktor-Anmeldung eingeschaltet."],
  totpOff: ["Zwei-Faktor-Anmeldung ausgeschaltet", "für dein Konto ist die Zwei-Faktor-Anmeldung ausgeschaltet worden."],
  role: ["Deine Rolle wurde geändert", "ein Administrator hat die Rolle deines Kontos geändert."],
  email: ["Deine E-Mail-Adresse wurde geändert", "die E-Mail-Adresse deines Kontos wurde geändert."],
  reset: ["Zurücksetzen deines Passworts", "ein Administrator hat das Zurücksetzen deines Passworts ausgelöst."],
};

/** Sends with the given settings; throws if the mail server does not accept the mail. */
export async function sendMail(s: Settings, to: string, subject: string, text: string) {
  const security = s.mailSecurity ?? "starttls";
  const transport = nodemailer.createTransport({
    host: s.mailHost,
    port: s.mailPort ?? PORTS[security],
    secure: security === "tls",
    // Never fall back to an open connection: the password would travel readable.
    requireTLS: security === "starttls",
    ignoreTLS: security === "none",
    ...(s.mailUser ? { auth: { user: s.mailUser, pass: s.mailPassword ?? "" } } : {}),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  try {
    await transport.sendMail({ from: { name: "Torball-Turniere", address: s.mailFrom! }, to, subject, text });
  } finally {
    transport.close();
  }
}

/** What went wrong, as far as the person at the settings page can do something about it. */
export function mailProblem(e: unknown) {
  const code = (e as { code?: string }).code;
  if (code === "EAUTH" || code === "ENOAUTH") return "The mail server refused the sign-in";
  if (code === "EENVELOPE" || code === "EMESSAGE") return "The mail server refused the sender or the mail";
  return "The mail server cannot be reached this way";
}

export function createMailer(store: Store, cfg: Config, log: { error(obj: unknown, msg: string): void }) {
  /** Sends if mail is switched on; returns whether it did. A failure never breaks the action itself. */
  async function send(to: string, subject: string, text: string) {
    try {
      const s = await readSettings(store, cfg);
      if (!s.mailOn) return false;
      await sendMail(s, to, subject, text);
      return true;
    } catch (err) {
      log.error({ err }, "mail could not be sent");
      return false;
    }
  }

  /**
   * Tells the person that something about their account changed: in the app, because many
   * installations send no mail, and by mail if there is one. Never breaks the change itself.
   */
  async function notify(userId: string, kind: AccountNotice["kind"], own: boolean) {
    try {
      const notice: AccountNotice = { id: crypto.randomUUID(), at: new Date().toISOString(), kind, own };
      const user = await store.updateUser(userId, (u) => ({ ...u, notices: [notice, ...(u.notices ?? [])].slice(0, KEEP_NOTICES) }));
      const [subject, text] = CHANGES[kind];
      // The reset link itself is already a mail.
      if (user && kind !== "reset")
        await send(user.email, subject, `Hallo ${user.name},\n\n${text}\n\nWarst du das nicht oder hast du es nicht erwartet? Dann melde dich bitte gleich bei einem Administrator.\n`);
    } catch (err) {
      log.error({ err }, "notice about an account change failed");
    }
  }

  return { send, notify };
}
