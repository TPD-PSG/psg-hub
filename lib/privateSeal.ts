// Replacing TeamTrack, stage 1b (7 Dec 2026): encryption for private details kept in the database
// (crew private details, supplier bank numbers). AES-256-GCM with a key derived from the Hub's
// AUTH_SECRET, one key per purpose, so a copy of the database alone can't be read. No database here,
// so the tests use it directly.
// Its own key (round 5 audit, 13 Dec 2026): once PRIVATE_SEAL_KEY is set, new values are sealed with it
// ("s2.") and older ones ("s1.", from AUTH_SECRET) are moved over after the next deploy (lib/resealPrivate),
// so AUTH_SECRET can then change (say, to sign everyone out) without losing bank details or the Wise key.
// PRIVATE_SEAL_KEY itself must never change: it's kept in 1Password.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

export type SealPurpose = "crew-private" | "supplier-bank" | "rec-starter" | "wise-key" | "totp"; // rec-starter: Recruitment stage 5 new starter forms

function key(purpose: SealPurpose, secret: string): Buffer {
  if (!secret || secret.length < 16) throw new Error("AUTH_SECRET isn't set, so private details can't be stored safely");
  return Buffer.from(hkdfSync("sha256", secret, "psg-hub", `private-${purpose}`, 32));
}

const PREFIX = "s1.", PREFIX2 = "s2.";
/** Is this a sealed value (rather than an older plain one)? */
export const isSealed = (v: string | null | undefined) => typeof v === "string" && (v.startsWith(PREFIX) || v.startsWith(PREFIX2));
/** Sealed with the old key (AUTH_SECRET), so due to move to PRIVATE_SEAL_KEY once that's set. */
export const onOldKey = (v: string | null | undefined) => typeof v === "string" && v.startsWith(PREFIX) && !!sealKey();
const sealKey = () => process.env.PRIVATE_SEAL_KEY ?? "";

/** `secret` is for tests: given, it's used with the old "s1." format, as before. */
export function seal(plain: string, purpose: SealPurpose, secret?: string): string {
  const own = secret === undefined ? sealKey() : "";
  const k = own ? key(purpose, own) : key(purpose, secret ?? process.env.AUTH_SECRET ?? "");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `${own ? PREFIX2 : PREFIX}${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${body.toString("base64url")}`;
}

/** Opens a sealed value. A plain (not yet sealed) value comes back as it is; a damaged one as null. */
export function unseal(v: string | null | undefined, purpose: SealPurpose, secret?: string): string | null {
  if (v == null) return null;
  if (!isSealed(v)) return v;
  const two = v.startsWith(PREFIX2);
  const s = two ? (secret ?? sealKey()) : (secret ?? process.env.AUTH_SECRET ?? "");
  const [iv, tag, body] = v.slice(PREFIX.length).split(".");
  if (!iv || !tag || !body) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", key(purpose, s), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
