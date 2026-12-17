// One-time links for an invitation, a new password or a new e-mail address.
import { randomBytes } from "node:crypto";
import { sha256, type Store, type TokenDoc } from "./store.ts";

export const INVITE_DAYS = 7;
export const RESET_MINUTES = 60;
export const EMAIL_HOURS = 24;

/** One open link per kind and account: a new one replaces the old. */
export async function newToken(store: Store, kind: TokenDoc["kind"], userId: string) {
  for (const old of await store.findAll<TokenDoc>({ docType: "token", userId, kind })) {
    if (old._rev) await store.remove(old._id, old._rev).catch(() => {});
  }
  const token = randomBytes(24).toString("base64url");
  const minutes = kind === "invite" ? INVITE_DAYS * 24 * 60 : kind === "email" ? EMAIL_HOURS * 60 : RESET_MINUTES;
  await store.put<TokenDoc>({
    _id: `token:${sha256(token)}`,
    docType: "token",
    kind,
    userId,
    expiresAt: new Date(Date.now() + minutes * 60_000).toISOString(),
  });
  return token;
}

/** The token travels in the fragment, which a browser never sends: it can end up in no log. */
export const tokenLink = (base: string, token: string) => `${base}/konto#t=${token}`;
