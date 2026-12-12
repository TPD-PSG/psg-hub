// The Wise bank feed (13 Dec 2026): settings, the Hub's signing key, and reading new money in.
// WISE_API_TOKEN (a read-only personal token from Wise › Settings › API tokens) is a Railway variable;
// the key pair is made by the Hub, its private half kept sealed in the database.
import { generateKeyPairSync } from "crypto";
import { prisma } from "@/lib/prisma";
import { seal, unseal } from "@/lib/privateSeal";
import { wiseMoneyIn } from "@/lib/wiseCore";

const KEY = "wise.privateKey", PUB = "wise.publicKey", LAST = "wise.lastCheck";
const get = async (key: string) => (await prisma.setting.findUnique({ where: { key } }))?.value ?? null;
const put = (key: string, value: string) => prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } });

export async function wiseStatus() {
  const last = await get(LAST);
  return { token: !!process.env.WISE_API_TOKEN, publicKey: await get(PUB), last: last ? JSON.parse(last) as { at: string; added?: number; error?: string } : null };
}

/** Makes the Hub's key pair (once; again only if asked). Returns the public key to add in Wise. */
export async function makeWiseKey(replace = false) {
  const have = await get(PUB);
  if (have && !replace) return have;
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  await put(KEY, seal(privateKey, "wise-key"));
  await put(PUB, publicKey);
  return publicKey;
}

/** Reads money in since the last check (the last 14 days the first time, overlapping by 3 days so
 *  nothing late is missed; ones already read are skipped). */
export async function checkWise(now = new Date()) {
  const token = process.env.WISE_API_TOKEN;
  if (!token) return { error: "The Wise feed isn't switched on yet (WISE_API_TOKEN isn't set)" };
  const lastRaw = await get(LAST);
  const last = lastRaw ? new Date(JSON.parse(lastRaw).okAt ?? 0) : null;
  const from = new Date(Math.max((last?.getTime() ?? 0) - 3 * 864e5, now.getTime() - (last ? 60 : 14) * 864e5));
  try {
    const txs = await wiseMoneyIn(from, now, { token, privateKey: unseal(await get(KEY), "wise-key"), fetch: fetch as never, profileId: Number(process.env.WISE_PROFILE_ID) || undefined });
    let added = 0;
    for (const t of txs) {
      const r = await prisma.bankLine.createMany({ data: [{ ...t }] }).catch(() => ({ count: 0 })); // already read: unique externalId
      added += r.count;
    }
    await put(LAST, JSON.stringify({ at: now.toISOString(), okAt: now.toISOString(), added }));
    return { added };
  } catch (e) {
    const error = e instanceof Error ? e.message : "Couldn't reach Wise";
    await put(LAST, JSON.stringify({ at: now.toISOString(), okAt: last?.toISOString() ?? null, error }));
    return { error };
  }
}
