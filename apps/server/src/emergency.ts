// Emergency access for an admin who lost password, mailbox or authenticator app. Deliberately only
// as a command on the server: a door on the website would be open to an attacker as well.
import type { Config } from "./config.ts";
import { createMailer } from "./mail.ts";
import { readSettings } from "./settings.ts";
import type { Store, UserDoc } from "./store.ts";
import { newToken, tokenLink } from "./tokens.ts";

type Result =
  | { name: string; email: string; link: string; totp?: "on" | "off" }
  | { problem: "none" | "locked" | "several"; emails?: string[] };

export async function emergencyAccess(store: Store, cfg: Config, { email, totpOff }: { email?: string; totpOff?: boolean }): Promise<Result> {
  const admins = (await store.findAll<UserDoc>({ docType: "user", globalRole: "admin" })).filter((u) => u.passwordHash);
  const wanted = email?.trim().toLowerCase();
  const found = admins.filter((u) => (wanted ? u.email === wanted : !u.locked));
  if (!found.length) return { problem: "none" };
  if (found.length > 1) return { problem: "several", emails: found.map((u) => u.email).sort() };
  const user = found[0]!;
  if (user.locked) return { problem: "locked" };
  const { notify } = createMailer(store, cfg, console);
  if (totpOff && user.totp) {
    await store.updateUser(user._id, ({ totp: _t, totpPending: _p, ...rest }) => rest);
    await notify(user._id, "totpOff", false);
  }
  const token = await newToken(store, "reset", user._id);
  await notify(user._id, "reset", false);
  const base = (await readSettings(store, cfg)).publicUrl ?? `http://localhost:${cfg.port}`;
  return { name: user.name, email: user.email, link: tokenLink(base, token), ...(user.totp ? { totp: totpOff ? ("off" as const) : ("on" as const) } : {}) };
}
