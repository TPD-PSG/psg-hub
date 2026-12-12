// The Wise bank feed (13 Dec 2026): settings, the Hub's signing key, and reading new money in.
// WISE_API_TOKEN (a read-only personal token from Wise › Settings › API tokens) is a Railway variable;
// the key pair is made by the Hub, its private half kept sealed in the database.
import { autoReconcile } from "@/lib/bankMatch";
import { createPublicKey, generateKeyPairSync } from "crypto";
import { prisma } from "@/lib/prisma";
import { seal, unseal } from "@/lib/privateSeal";
import { wiseActivitiesIn, wiseBalances, type WiseTx, londonNoon } from "@/lib/wiseCore";
import { bankOf } from "@/lib/cashFlow";

const KEY = "wise.privateKey", PUB = "wise.publicKey", LAST = "wise.lastCheck", BAL = "wise.balances", ENT = "wise.entityId";
export const WISE_NOTE = "From Wise (filled in by the Hub)";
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
  const bal = await get(BAL);
  const ent = Number(await get(ENT)) || null;
  return { token: !!process.env.WISE_API_TOKEN, publicKey, keyChanged: changed, entityId: ent, balances: bal ? JSON.parse(bal) as { at: string; list: { currency: string; value: number }[] } : null, last: last ? JSON.parse(last) as { at: string; added?: number; error?: string; seen?: number; types?: Record<string, number>; matched?: number; coded?: number } : null };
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
    // The balance, for cash flow (13 Dec 2026): a hiccup here doesn't spoil the check
    const balance = await readWiseBalance(token, now).catch(() => null);
    return { added, seen: count.seen, ...auto, balance };
  } catch (e) {
    const error = e instanceof Error ? e.message : "Couldn't reach Wise";
    await put(LAST, JSON.stringify({ at: now.toISOString(), okAt: last?.toISOString() ?? null, error }));
    return { error };
  }
}

/** Saves money-in lines, skipping ones already read (unique per Wise id). Returns how many were new. */
/**
 * Lines from an uploaded statement CSV (round 5 audit, 13 Dec 2026). Wise gives the same payment a different
 * ID in the CSV than in the feed, so a row is skipped when a line already read has the same day, amount,
 * direction and currency (as many times as it's there already, so two £60 direct debits on a day still
 * both come in once). They're marked "csv": the Hub only matches them by itself on an invoice number.
 */
export async function addCsvLines(txs: WiseTx[]) {
  const seen = new Map<string, number>();
  const key = (t: { date: Date; amount: number; currency: string; direction?: string | null }) => `${t.date.toISOString().slice(0, 10)}|${t.amount.toFixed(2)}|${t.currency}|${t.direction ?? "in"}`;
  if (txs.length) {
    const ds = txs.map(t => t.date.getTime());
    const have = await prisma.bankLine.findMany({ where: { date: { gte: new Date(Math.min(...ds) - 2 * 86400000), lte: new Date(Math.max(...ds) + 2 * 86400000) } }, select: { date: true, amount: true, currency: true, direction: true, externalId: true } });
    const ids = new Set(txs.map(t => t.externalId));
    for (const h of have) if (!ids.has(h.externalId)) { const k = key({ ...h, date: londonNoon(h.date) }); seen.set(k, (seen.get(k) ?? 0) + 1); }
  }
  const fresh: WiseTx[] = [];
  let skipped = 0;
  for (const t of txs) {
    const k = key(t), n = seen.get(k) ?? 0;
    if (n > 0) { seen.set(k, n - 1); skipped++; continue; }
    fresh.push({ ...t, source: "csv" } as WiseTx);
  }
  return { added: await addBankLines(fresh), skipped };
}

export async function addBankLines(txs: WiseTx[]) {
  let added = 0;
  // Skip the ones already saved first (13 Dec 2026): the hourly check reads back over recent days, and
  // letting the database refuse each copy filled the live log with errors
  const have = new Set((txs.length ? await prisma.bankLine.findMany({ where: { externalId: { in: txs.map(t => t.externalId) } }, select: { externalId: true } }) : []).map(l => l.externalId));
  for (const t of txs.filter(t => !have.has(t.externalId))) {
    const r = await prisma.bankLine.createMany({ data: [{ ...t }] }).catch(() => ({ count: 0 }));
    added += r.count;
  }
  return added;
}

/** Reads the Wise balances, keeps them to show, and fills in the chosen company's bank balance on Cash flow
 *  with the pounds balance (one entry a day, kept up to date through the day). */
async function readWiseBalance(token: string, now: Date) {
  const list = await wiseBalances({ token, privateKey: unseal(await get(KEY), "wise-key"), fetch: fetch as never, profileId: Number(process.env.WISE_PROFILE_ID) || undefined });
  await put(BAL, JSON.stringify({ at: now.toISOString(), list }));
  const gbp = list.find(b => b.currency === "GBP");
  const ent = Number(await get(ENT));
  if (gbp && ent) await saveWiseBalance(ent, gbp.value, now);
  return gbp?.value ?? null;
}

/** The chosen company's bank balance from Wise: today's entry updated, or a new one for a new day. */
export async function saveWiseBalance(entityId: number, amount: number, now = new Date()) {
  const entities = await prisma.entity.findMany({ select: { id: true, name: true, shortName: true, bankWithId: true } });
  if (!entities.some(e => e.id === entityId)) return null;
  const holder = bankOf(entities, entityId);
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const today = await prisma.bankBalance.findFirst({ where: { entityId: holder, notes: WISE_NOTE, asOf: { gte: dayStart } }, orderBy: { asOf: "desc" } });
  return today
    ? prisma.bankBalance.update({ where: { id: today.id }, data: { amount, asOf: now } })
    : prisma.bankBalance.create({ data: { entityId: holder, amount, asOf: now, notes: WISE_NOTE } });
}

/** Which company the Wise account belongs to (whose bank balance it fills in), or none. */
export async function setWiseEntity(entityId: number | null) {
  if (entityId == null) { await prisma.setting.deleteMany({ where: { key: ENT } }); return; }
  await put(ENT, String(entityId));
  const bal = await get(BAL);
  const gbp = bal ? (JSON.parse(bal) as { list: { currency: string; value: number }[] }).list.find(b => b.currency === "GBP") : null;
  if (gbp) await saveWiseBalance(entityId, gbp.value);
}
