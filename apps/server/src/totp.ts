// Two-factor codes (TOTP, RFC 6238): six digits, 30 seconds, SHA-1 - what every authenticator app
// uses by default. Small enough to need no library; the test uses the vectors of the RFC.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_MS = 30_000;

/** 160 random bits as Base32: the key people can also type into their app. */
export function newTotpSecret(): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of randomBytes(20)) {
    value = ((value << 8) | byte) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out;
}

function decode(secret: string): Buffer {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const c of secret) {
    value = ((value << 5) | ALPHABET.indexOf(c)) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out.push((value >> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function totpCode(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", decode(secret)).update(counter).digest();
  const offset = mac[19]! & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/**
 * The time step a code belongs to, or null. One step of clock difference either way is accepted.
 * Codes up to `after` count as used: whoever accepts a code must store the returned step.
 */
export function checkTotp(secret: string, code: string, after = 0, now = Date.now()): number | null {
  const given = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(given)) return null;
  const current = Math.floor(now / STEP_MS);
  for (const step of [current, current - 1, current + 1])
    if (step > after && timingSafeEqual(Buffer.from(totpCode(secret, step)), Buffer.from(given))) return step;
  return null;
}

/** What the QR code contains. */
export const totpUri = (secret: string, email: string) =>
  `otpauth://totp/${encodeURIComponent(`Torball-Turniere:${email}`)}?secret=${secret}&issuer=Torball-Turniere`;
