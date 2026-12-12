// The Wise bank feed (13 Dec 2026): settings, the Hub's signing key, and reading new money in.
// WISE_API_TOKEN (a read-only personal token from Wise › Settings › API tokens) is a Railway variable;
// the key pair is made by the Hub, its private half kept sealed in the database.
import { autoReconcile } from "@/lib/bankMatch";
import { createPublicKey, generateKeyPairSync } from "crypto";
import { prisma } from "@/lib/prisma";
import { seal, unseal } from "@/lib/privateSeal";
import { wiseActivitiesIn, type WiseTx } from "@/lib/wiseCore";

const KEY = "wise.privateKey", PUB = "wise.publicKey", LAST = "wise.lastCheck";
const get = async (key: string) => (await prisma.setting.findUnique({ where: { key } }))?.value ?? null;
const put = (key: string, value: string) => prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } });

/** The public key, always worked out from the private key the Hub signs with, so the one shown to add
 *  in Wise can never be the other half of a different pair (13 Dec 2026). */
async function publicKeyNow() {
  const priv = unseal(await get(KEY), "wise-key");
  if (!priv) return null;
  try { return createPublicKey(priv).export({ type: "spki", format: "pem" }).toString(); } catch { return null; }
}

export async function wiseStatus() {
  const last = await get(LAST);
  const publicKey = await publicKeyNow();
  // Shown before 13 Dec from its own copy: if that differs, the key in Wise needs replacing
  const stored = await get(PUB);
  const changed = !!publicKey && !!stored && stored.replace(/\s/g, "") !== publicKey.replace(/\s/g, "");
  return { token: !!process.env.WISE_API_TOKEN, publicKey, keyChanged: changed, last: last ? JSON.parse(last) as { at: string; added?: number; error?: string; seen?: number; types?: Record<string, number>; matched?: number; coded?: number } : null };
}

let making: Promise<string> | null = null;
/** Makes the Hub's key pair (once; again only if asked). Returns the public key to add in Wise.
 *  Two presses at once make one pair, not two. */
export async function makeWiseKey(replace = false): Promise<string> {
  if (making) return making;
  making = (async () => {
    const have = await publicKeyNow();
    if (have && !replace) return have;
    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
    await put(KEY, seal(privateKey, "wise-key"));
    await put(PUB, publicKey);
    return publicKey;
  })().finally(() => { making = null; });
  return making;
}

/** Reads money in since the last check (the last 14 days the first time, overlapping by 3 days so
 *  nothing late is missed; ones already read are skipped). */
export async function checkWise(now = new Date()) {
  const token = process.env.WISE_API_TOKEN;
  if (!token) return { error: "The Wise feed isn't switched on yet (WISE_API_TOKEN isn't set)" };
  const lastRaw = await get(LAST);
  const okAt = lastRaw ? JSON.parse(lastRaw).okAt : null;
  const last = okAt ? new Date(okAt) : null;
  const from = new Date(Math.max((last?.getTime() ?? 0) - 3 * 864e5, now.getTime() - (last ? 60 : 14) * 864e5));
  try {
    // The activity list: statements now need a person to pass Wise's check (13 Dec 2026)
    const { txs, count } = await wiseActivitiesIn(from, now, { token, privateKey: unseal(await get(KEY), "wise-key"), fetch: fetch as never, profileId: Number(process.env.WISE_PROFILE_ID) || undefined });
    const added = await addBankLines(txs);
    // Then match everything it's sure of (13 Dec 2026)
    const auto = added ? await autoReconcile().catch(() => ({ matched: 0, coded: 0 })) : { matched: 0, coded: 0 };
    await put(LAST, JSON.stringify({ at: now.toISOString(), okAt: now.toISOString(), added, seen: count.seen, types: count.types, matched: auto.matched, coded: auto.coded }));
    return { added, seen: count.seen, ...auto };
  } catch (e) {
    const error = e instanceof Error ? e.message : "Couldn't reach Wise";
    await put(LAST, JSON.stringify({ at: now.toISOString(), okAt: last?.toISOString() ?? null, error }));
    return { error };
  }
}

/** Saves money-in lines, skipping ones already read (unique per Wise id). Returns how many were new. */
export async function addBankLines(txs: WiseTx[]) {
  let added = 0;
  for (const t of txs) {
    const r = await prisma.bankLine.createMany({ data: [{ ...t }] }).catch(() => ({ count: 0 }));
    added += r.count;
  }
  return added;
}
