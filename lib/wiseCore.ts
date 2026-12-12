// The Wise bank feed (13 Dec 2026, Toby: live bank feed, the bank is Wise). Reads the business account's
// balance statements with a read-only API token. Wise asks for statements to be signed (strong customer
// authentication): its first answer is a 403 with a one-time token, which is signed with the Hub's
// private key (its public half is added in Wise) and sent again. Takes fetch as a parameter so the tests
// use a stand-in Wise and never the real one.
import { sign } from "crypto";

export const WISE_API = "https://api.wise.com";
type Fetch = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; headers: { get(n: string): string | null }; json(): Promise<unknown>; text(): Promise<string> }>;
export type WiseTx = { externalId: string; currency: string; date: Date; amount: number; counterparty: string | null; reference: string | null; description: string | null };

/** A GET to Wise, signing the one-time token if it asks. */
export async function wiseGet(path: string, o: { token: string; privateKey: string | null; fetch: Fetch; base?: string }): Promise<unknown> {
  const url = `${o.base ?? WISE_API}${path}`;
  const headers: Record<string, string> = { Authorization: `Bearer ${o.token}` };
  let r = await o.fetch(url, { headers });
  const ott = r.status === 403 ? r.headers.get("x-2fa-approval") : null;
  if (ott) {
    if (!o.privateKey) throw new Error("Wise wants statements signed: make the Hub's key and add it in Wise first");
    const sig = sign("sha256", Buffer.from(ott), o.privateKey).toString("base64");
    r = await o.fetch(url, { headers: { ...headers, "x-2fa-approval": ott, "X-Signature": sig } });
  }
  if (r.ok) return r.json();
  // Which step and Wise's own reason, so a refusal can be put right (13 Dec 2026). Never the token.
  const step = path.includes("balance-statements") ? "reading the statement" : path.includes("/balances") ? "listing the balances" : path.includes("/profiles") ? "finding the account" : "asking Wise";
  let why = "";
  try {
    const t = (await r.text()).slice(0, 600);
    try { const j = JSON.parse(t) as { error?: string; message?: string; error_description?: string; errors?: { message?: string; code?: string }[] }; why = j.errors?.map(e => e.message || e.code).filter(Boolean).join("; ") || j.message || j.error_description || j.error || ""; } catch { why = t.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200); }
  } catch { /* no body */ }
  const sca = r.headers.get("x-2fa-approval-result");
  const detail = [`Wise answered ${r.status} when ${step}`, ott ? `after signing${sca ? ` (${sca})` : ""}` : "", why ? `: ${why}` : ""].filter(Boolean).join(" ");
  if (r.status === 401) throw new Error(`Wise didn't accept the API token (WISE_API_TOKEN). ${detail}`);
  if (r.status === 403) throw new Error(`Wise refused. ${detail}`);
  throw new Error(detail);
}

type Profile = { id: number; type: string };
type Balance = { id: number; currency: string };
type Statement = { transactions?: { type: string; date: string; amount: { value: number; currency: string }; referenceNumber: string; details?: { description?: string; senderName?: string; paymentReference?: string } }[] };

/** Money in on the business account's GBP and EUR balances between two times. */
export async function wiseMoneyIn(from: Date, to: Date, o: { token: string; privateKey: string | null; fetch: Fetch; base?: string; profileId?: number; currencies?: string[] }): Promise<WiseTx[]> {
  let profileId = o.profileId;
  if (!profileId) {
    const ps = await wiseGet("/v2/profiles", o) as Profile[];
    profileId = (ps.find(p => p.type?.toUpperCase() === "BUSINESS") ?? ps[0])?.id;
    if (!profileId) throw new Error("No Wise profile found for that token");
  }
  const want = (o.currencies ?? ["GBP", "EUR"]).map(c => c.toUpperCase());
  const balances = (await wiseGet(`/v4/profiles/${profileId}/balances?types=STANDARD`, o) as Balance[]).filter(b => want.includes(b.currency));
  const out: WiseTx[] = [];
  for (const b of balances) {
    const q = `currency=${b.currency}&intervalStart=${from.toISOString()}&intervalEnd=${to.toISOString()}&type=COMPACT`;
    const st = await wiseGet(`/v1/profiles/${profileId}/balance-statements/${b.id}/statement.json?${q}`, o) as Statement;
    for (const t of st.transactions ?? []) {
      if (t.type !== "CREDIT" || !(t.amount?.value > 0) || !t.referenceNumber) continue;
      out.push({ externalId: t.referenceNumber, currency: t.amount.currency || b.currency, date: new Date(t.date), amount: Math.round(t.amount.value * 100) / 100,
        counterparty: t.details?.senderName?.trim() || null, reference: t.details?.paymentReference?.trim() || null, description: t.details?.description?.trim() || null });
    }
  }
  return out;
}

// ── Money in from the activity list (13 Dec 2026) ─────────────────────────────────────────────────
// Wise now wants a person to pass a check (PIN or text code) before a token can read statements, so the
// hourly feed reads the account's activity list instead, which a read-only token can. It's thinner: a
// title (usually who it's from) and the amount as text, no separate payment reference.
type Activity = { id: string; type: string; title?: string; description?: string; primaryAmount?: string; secondaryAmount?: string; status?: string; createdOn?: string };
export type ActivityCount = { seen: number; types: Record<string, number> };

const plain = (s: string | undefined) => (s ?? "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

/** One activity → money in, or null. Money in: an amount marked + or <positive>, or a deposit with no
 *  minus sign; completed only; pounds and euros only. */
export function activityIn(a: Activity, currencies = ["GBP", "EUR"]): WiseTx | null {
  if (a.status && a.status !== "COMPLETED") return null;
  const raw = a.primaryAmount ?? "";
  const m = plain(raw).replace(/\u2212/g, "-").match(/([+-])?\s*([A-Z]{3})?\s*([+-])?\s*([\d,]+(?:\.\d+)?)\s*([A-Z]{3})?/);
  if (!m) return null;
  const sign = m[1] || m[3] || "";
  const currency = (m[5] || m[2] || "").toUpperCase();
  const amount = Math.round(Number(m[4].replace(/,/g, "")) * 100) / 100;
  const positive = /<positive>/i.test(raw) || /<positive>/i.test(a.title ?? "") || sign === "+";
  const negative = sign === "-" || /<negative>/i.test(raw);
  const incoming = !negative && (positive || a.type === "BALANCE_DEPOSIT");
  if (!incoming || !(amount > 0) || !currencies.includes(currency)) return null;
  return { externalId: `ACT-${a.id}`, currency, date: new Date(a.createdOn ?? Date.now()), amount,
    counterparty: plain(a.title) || null, reference: null, description: plain(a.description) || null };
}

/** Money in on the business account's activity list between two times, with a count of what Wise listed. */
export async function wiseActivitiesIn(from: Date, to: Date, o: { token: string; privateKey: string | null; fetch: Fetch; base?: string; profileId?: number }): Promise<{ txs: WiseTx[]; count: ActivityCount }> {
  let profileId = o.profileId;
  if (!profileId) {
    const ps = await wiseGet("/v2/profiles", o) as Profile[];
    profileId = (ps.find(p => p.type?.toUpperCase() === "BUSINESS") ?? ps[0])?.id;
    if (!profileId) throw new Error("No Wise profile found for that token");
  }
  const txs: WiseTx[] = [];
  const count: ActivityCount = { seen: 0, types: {} };
  let cursor: string | null = null;
  for (let page = 0; page < 20; page++) {
    const q = `since=${encodeURIComponent(from.toISOString())}&until=${encodeURIComponent(to.toISOString())}&size=100${cursor ? `&nextCursor=${encodeURIComponent(cursor)}` : ""}`;
    const r = await wiseGet(`/v1/profiles/${profileId}/activities?${q}`, o) as { cursor?: string | null; activities?: Activity[] };
    for (const a of r.activities ?? []) {
      count.seen++;
      count.types[a.type] = (count.types[a.type] ?? 0) + 1;
      const t = activityIn(a);
      if (t) txs.push(t);
    }
    cursor = r.cursor ?? null;
    if (!cursor || !(r.activities ?? []).length) break;
  }
  return { txs, count };
}

/** Lines from a Wise statement CSV (downloaded from Wise › Statements). Money in only. */
export function wiseCsvLines(rows: string[][]): WiseTx[] | { error: string } {
  if (rows.length < 2) return { error: "No rows in that file" };
  const h = rows[0].map(x => x.toLowerCase().replace(/[^a-z]/g, ""));
  const col = (...names: string[]) => { for (const n of names) { const i = h.indexOf(n); if (i >= 0) return i; } return -1; };
  const id = col("transferwiseid", "id", "transactionid"), date = col("date", "createdon", "datetime"), amount = col("amount"), currency = col("currency");
  const payer = col("payername", "from", "sendername"), ref = col("paymentreference", "reference"), desc = col("description", "details");
  if (id < 0 || date < 0 || amount < 0 || currency < 0) return { error: "That doesn't look like a Wise statement CSV (it needs the ID, Date, Amount and Currency columns)" };
  const dateOf = (s: string) => { const t = s.trim(); const m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/); return m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], 12)) : new Date(t); };
  const out: WiseTx[] = [];
  for (const r of rows.slice(1)) {
    const amt = Number((r[amount] ?? "").replace(/[,\s£€$]/g, ""));
    const d = dateOf(r[date] ?? "");
    if (!(amt > 0) || !r[id]?.trim() || isNaN(d.getTime())) continue;
    out.push({ externalId: r[id].trim(), currency: (r[currency] ?? "").trim().toUpperCase(), date: d, amount: Math.round(amt * 100) / 100,
      counterparty: payer >= 0 ? (r[payer] ?? "").trim() || null : null, reference: ref >= 0 ? (r[ref] ?? "").trim() || null : null, description: desc >= 0 ? (r[desc] ?? "").trim() || null : null });
  }
  return out;
}

// ── Matching money in to invoices ──────────────────────────────────────────────────────────────────
export type OpenInv = { id: number; number: string; party: string; left: number; clientName: string | null; accountRef: string | null };
export type Suggestion = { invoiceId: number; number: string; party: string; left: number; score: number; why: string[] };
const words = (s: string) => s.toLowerCase().replace(/\b(ltd|limited|plc|llp|the|and|co|productions?|uk)\b/g, " ").split(/[^a-z0-9]+/).filter(w => w.length > 2);

/** Invoices this money might be for, best first: its number in the reference, the same amount as is
 *  left, and the payer's name like the client's. Only ones with at least one of those. */
export function suggest(line: { amount: number; counterparty: string | null; reference: string | null; description: string | null }, open: OpenInv[], max = 3): Suggestion[] {
  const text = `${line.reference ?? ""} ${line.description ?? ""}`.toLowerCase();
  const payer = new Set(words(line.counterparty ?? ""));
  const out: Suggestion[] = [];
  for (const i of open) {
    const why: string[] = [];
    let score = 0;
    const num = i.number.toLowerCase();
    if (num.length >= 3 && new RegExp(`(^|[^a-z0-9])${num.replace(/[^a-z0-9]/g, "\\$&")}([^a-z0-9]|$)`).test(text)) { score += 60; why.push(`${i.number} in the reference`); }
    if (Math.abs(i.left - line.amount) < 0.005) { score += 30; why.push("same amount as is owed"); }
    const names = new Set([...words(i.clientName ?? ""), ...words(i.party)]);
    if (payer.size && [...payer].some(w => names.has(w))) { score += 20; why.push("payer's name matches"); }
    if (i.accountRef && text.includes(i.accountRef.toLowerCase())) { score += 10; why.push("their Sage account in the reference"); }
    if (score >= 20 && (why.length > 1 || score >= 30)) out.push({ invoiceId: i.id, number: i.number, party: i.party, left: i.left, score, why });
  }
  return out.sort((a, b) => b.score - a.score || a.left - b.left).slice(0, max);
}
