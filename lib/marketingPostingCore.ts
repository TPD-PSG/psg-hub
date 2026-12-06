// Direct posting rules (Marketing stage 1e, 6 Dec 2026). No database or network here, so the tests
// use it directly: token encryption, signed picture links for Instagram, what each platform is sent,
// and which posts are due. The sending itself is in lib/marketingPosting.ts.
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

export const DIRECT_CHANNELS = ["linkedin", "facebook", "instagram"] as const;
export type DirectChannel = (typeof DIRECT_CHANNELS)[number];
export const isDirect = (c: string | null | undefined): c is DirectChannel => !!c && (DIRECT_CHANNELS as readonly string[]).includes(c);

/** Tried once more on the next run, then marked failed. */
export const MAX_ATTEMPTS = 2;
/** Warn this many days before a connection runs out. */
export const EXPIRY_WARN_DAYS = 14;

// ── Tokens are stored encrypted (AES-256-GCM, key derived from the Hub's AUTH_SECRET) ─────────
function key(secret: string): Buffer {
  if (!secret || secret.length < 16) throw new Error("AUTH_SECRET isn't set, so connections can't be stored safely");
  return Buffer.from(hkdfSync("sha256", secret, "psg-hub", "marketing-channel-tokens", 32));
}
export function sealToken(plain: string, secret = process.env.AUTH_SECRET ?? ""): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(secret), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${body.toString("base64url")}`;
}
export function openToken(sealed: string | null | undefined, secret = process.env.AUTH_SECRET ?? ""): string | null {
  if (!sealed) return null;
  const [v, iv, tag, body] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !body) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", key(secret), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

// ── Signed state for the "Connect" round trip (stops someone else's callback being accepted) ──
const mac = (s: string, secret: string) => createHmac("sha256", secret).update(s).digest("base64url");
export function signState(data: { brandId: number; platform: string; userId: number; at: number }, secret = process.env.AUTH_SECRET ?? ""): string {
  const raw = Buffer.from(JSON.stringify(data)).toString("base64url");
  return `${raw}.${mac(`state.${raw}`, secret)}`;
}
export function readState(state: string | null | undefined, now = Date.now(), secret = process.env.AUTH_SECRET ?? ""): { brandId: number; platform: string; userId: number } | null {
  if (!state) return null;
  const [raw, sig] = state.split(".");
  if (!raw || !sig) return null;
  const want = mac(`state.${raw}`, secret);
  if (want.length !== sig.length || !timingSafeEqual(Buffer.from(want), Buffer.from(sig))) return null;
  try {
    const d = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (typeof d.at !== "number" || now - d.at > 15 * 60e3) return null; // 15 minutes to finish signing in
    return { brandId: Number(d.brandId), platform: String(d.platform), userId: Number(d.userId) };
  } catch {
    return null;
  }
}

// ── Picture links Instagram can fetch (Instagram only takes a public URL) ─────────────────────
/** A link to one picture that works for an hour, for the platform to fetch while posting. */
export function pictureToken(assetId: number, expires: number, secret = process.env.AUTH_SECRET ?? ""): string {
  return `${expires}.${mac(`asset.${assetId}.${expires}`, secret).slice(0, 32)}`;
}
export function pictureTokenOk(assetId: number, token: string | null, now = Date.now(), secret = process.env.AUTH_SECRET ?? ""): boolean {
  if (!token) return false;
  const [exp, sig] = token.split(".");
  const expires = Number(exp);
  if (!Number.isFinite(expires) || expires < now || !sig) return false;
  const want = mac(`asset.${assetId}.${expires}`, secret).slice(0, 32);
  return want.length === sig.length && timingSafeEqual(Buffer.from(want), Buffer.from(sig));
}

// ── What each platform is sent ────────────────────────────────────────────────────────────────
/** LinkedIn Posts API body for a company page post, with an uploaded image if there is one. */
export function linkedinPost(orgId: string, text: string, imageUrn: string | null) {
  return {
    author: orgId.startsWith("urn:") ? orgId : `urn:li:organization:${orgId}`,
    commentary: escapeLinkedIn(text),
    visibility: "PUBLIC",
    distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
    ...(imageUrn ? { content: { media: { id: imageUrn } } } : {}),
  };
}
/** LinkedIn's "little text" format treats these characters as markup, so they're escaped. */
export function escapeLinkedIn(s: string): string {
  return s.replace(/[\\|{}@[\]()<>#*_~]/g, ch => `\\${ch}`);
}

/** The caption with the post's link added if it isn't already in it. */
export function postText(p: { caption: string | null; title: string; link?: string | null }): string {
  const base = (p.caption ?? "").trim() || p.title;
  return p.link && !base.includes(p.link) ? `${base}\n\n${p.link}` : base;
}

/** Which connection a post uses: its brand's own, or its parent's for a division. */
export function connectionBrand(b: { id: number; accountsFromId: number | null }): number {
  return b.accountsFromId ?? b.id;
}

/** A stable fingerprint of a token, for the record (never the token itself). */
export const tokenPrint = (t: string) => createHash("sha256").update(t).digest("hex").slice(0, 8);

/** Days until a connection runs out (null if it doesn't). */
export function daysLeft(expires: Date | string | null | undefined, now = new Date()): number | null {
  if (!expires) return null;
  return Math.floor((new Date(expires).getTime() - now.getTime()) / 86400e3);
}
