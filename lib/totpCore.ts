// Two-step sign-in (13 Dec 2026, round 5 audit): 6-digit codes from an authenticator app (Microsoft
// Authenticator, Google Authenticator, 1Password…), the standard TOTP way (RFC 6238: SHA-1, 30 seconds).
// No database here, so tests use it directly.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch); bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

/** A new secret: 20 random bytes, as the app expects it (base32). */
export const newSecret = () => base32Encode(randomBytes(20));

/** The code for one 30-second step. */
export function codeAt(secret: string, step: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", base32Decode(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, "0");
}

export const stepNow = (ms = Date.now()) => Math.floor(ms / 30_000);

/**
 * Checks a typed code against the steps either side of now (phones' clocks drift). Returns the step it
 * matched, so the same code can't be used twice (pass the last one used as `after`), or null.
 */
export function checkCode(secret: string, typed: string, after: number | null = null, ms = Date.now()): number | null {
  const code = String(typed ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return null;
  const now = stepNow(ms);
  for (const s of [now, now - 1, now + 1]) {
    if (after != null && s <= after) continue;
    const want = Buffer.from(codeAt(secret, s)), got = Buffer.from(code);
    if (timingSafeEqual(want, got)) return s;
  }
  return null;
}

/** The link an authenticator app reads from the QR code. */
export function otpauthUrl(secret: string, email: string, issuer = "PSG Hub") {
  return `otpauth://totp/${encodeURIComponent(`${issuer}:${email}`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

/** Ten one-time recovery codes (for a lost phone), and how they're stored (hashed). */
export function newRecoveryCodes() {
  const codes = Array.from({ length: 10 }, () => { const h = randomBytes(5).toString("hex"); return `${h.slice(0, 5)}-${h.slice(5)}`; });
  return { codes, stored: JSON.stringify(codes.map(hashRecovery)) };
}
export const hashRecovery = (c: string) => createHash("sha256").update(c.trim().toLowerCase().replace(/\s/g, "")).digest("hex");

/** Uses up a recovery code: the stored list without it, or null if it isn't one. */
export function spendRecovery(stored: string | null, typed: string): string | null {
  let list: string[] = [];
  try { list = JSON.parse(stored ?? "[]"); } catch { return null; }
  const h = hashRecovery(typed);
  if (!list.includes(h)) return null;
  return JSON.stringify(list.filter(x => x !== h));
}

/** Who has to use it: every staff login (Toby, 13 Dec 2026). Crew, clients and freelancers don't. */
export const needsTwoStep = (role: string | null | undefined) => role === "admin" || role === "member";
