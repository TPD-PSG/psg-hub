// The Wise bank feed (13 Dec 2026, Toby: live bank feed, the bank is Wise). Reads the business account's
// balance statements with a read-only API token. Wise asks for statements to be signed (strong customer
// authentication): its first answer is a 403 with a one-time token, which is signed with the Hub's
// private key (its public half is added in Wise) and sent again. Takes fetch as a parameter so the tests
// use a stand-in Wise and never the real one.
import { sign } from "crypto";

export const WISE_API = "https://api.wise.com";
type Fetch = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; headers: { get(n: string): string | null }; json(): Promise<unknown>; text(): Promise<string> }>;
// The London day it happened, at midday (round 5 audit, 13 Dec 2026): a card payment at 00:30 BST on
// 1 July is 23:30 UTC on 30 June, and would otherwise land in the June quarter and go to Sage as 30 June
const londonDayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });
export function londonNoon(when: string | number | Date): Date {
  const d = new Date(when);
  return isNaN(d.getTime()) ? d : new Date(`${londonDayFmt.format(d)}T12:00:00Z`);
}

export type WiseTx = { externalId: string; currency: string; date: Date; amount: number; counterparty: string | null; reference: string | null; description: string | null; direction?: "in" | "out"; kind?: string | null; wiseProfileId?: number | null; entityId?: number | null };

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

type Profile = { id: number; type: string; fullName?: string; details?: { name?: string; businessName?: string } };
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
      out.push({ externalId: t.referenceNumber, currency: t.amount.currency || b.currency, date: londonNoon(t.date), amount: Math.round(t.amount.value * 100) / 100,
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

// Moving money between our own Wise balances isn't money in or out
const OWN_MOVES = new Set(["INTERBALANCE", "AUTO_CONVERSION"]);
const OUT_TYPES = new Set(["CARD_PAYMENT", "CASH_WITHDRAWAL", "DIRECT_DEBIT_TRANSACTION", "BALANCE_ASSET_FEE", "BALANCE_HOLD_FEE", "CARD_ORDER", "BANK_DETAILS_ORDER", "SCHEDULED_SEND_ORDER", "BATCH_TRANSFER", "CLAIMABLE_SEND_ORDER", "INCORPORATION_ORDER", "PREFUNDING_TRANSFER"]);
/** What sort of money out an activity is. */
export function kindOf(type: string): string {
  if (type === "CARD_PAYMENT" || type === "CASH_WITHDRAWAL" || type === "CARD_CHECK") return "card";
  if (type === "DIRECT_DEBIT_TRANSACTION") return "direct_debit";
  if (/FEE|_ORDER$/.test(type) && type !== "SCHEDULED_SEND_ORDER" && type !== "CLAIMABLE_SEND_ORDER") return "fee";
  if (/TRANSFER|SEND_ORDER/.test(type)) return "transfer";
  return "other";
}

/** One activity → money in or out, or null. In: marked + or <positive>, or a deposit with no sign.
 *  Out: marked − or <negative>, or a kind that only goes out (card, direct debit, fee) with no + sign.
 *  Completed only; pounds and euros only; moves between our own balances left out. */
export function activityLine(a: Activity, currencies: string[] | null = ["GBP", "EUR"]): WiseTx | null {
  if (OWN_MOVES.has(a.type)) return null;
  const inn = activityIn(a, currencies);
  if (inn) return { ...inn, direction: "in" };
  if (a.status && a.status !== "COMPLETED") return null;
  const raw = a.primaryAmount ?? "";
  const m = plain(raw).replace(/\u2212/g, "-").match(/([+-])?\s*([A-Z]{3})?\s*([+-])?\s*([\d,]+(?:\.\d+)?)\s*([A-Z]{3})?/);
  if (!m) return null;
  const sign = m[1] || m[3] || "";
  const currency = (m[5] || m[2] || "").toUpperCase();
  const amount = Math.round(Number(m[4].replace(/,/g, "")) * 100) / 100;
  const out = sign === "-" || /<negative>/i.test(raw) || (sign !== "+" && OUT_TYPES.has(a.type)) || (sign !== "+" && a.type === "TRANSFER" && !/<positive>/i.test(raw)); // a transfer that isn't marked as in
  if (!out || !(amount > 0) || !/^[A-Z]{3}$/.test(currency) || (currencies && !currencies.includes(currency))) return null;
  return { externalId: `ACT-${a.id}`, currency, date: londonNoon(a.createdOn ?? Date.now()), amount,
    counterparty: plain(a.title) || null, reference: null, description: plain(a.description) || null, direction: "out", kind: kindOf(a.type) };
}

/** One activity → money in, or null. Money in: an amount marked + or <positive>, or a deposit with no
 *  minus sign; completed only; pounds and euros only. */
export function activityIn(a: Activity, currencies: string[] | null = ["GBP", "EUR"]): WiseTx | null {
  if (OWN_MOVES.has(a.type)) return null;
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
  if (!incoming || !(amount > 0) || !/^[A-Z]{3}$/.test(currency) || (currencies && !currencies.includes(currency))) return null;
  return { externalId: `ACT-${a.id}`, currency, date: londonNoon(a.createdOn ?? Date.now()), amount,
    counterparty: plain(a.title) || null, reference: null, description: plain(a.description) || null };
}

/** Money in and out on the business account's activity list between two times, with a count of what Wise listed. */
/** Every business account the token can see (13 Dec 2026: PSG and TWS each have one), with its name. */
export async function wiseBusinesses(o: { token: string; privateKey: string | null; fetch: Fetch; base?: string }): Promise<{ id: number; name: string }[]> {
  const ps = await wiseGet("/v2/profiles", o) as Profile[];
  const biz = ps.filter(p => p.type?.toUpperCase() === "BUSINESS");
  return (biz.length ? biz : ps.slice(0, 1)).map(p => ({ id: p.id, name: p.fullName || p.details?.businessName || p.details?.name || `Wise account ${p.id}` }));
}

export async function wiseActivitiesIn(from: Date, to: Date, o: { token: string; privateKey: string | null; fetch: Fetch; base?: string; profileId?: number; currencies?: string[] | null }): Promise<{ txs: WiseTx[]; count: ActivityCount }> {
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
      const t = activityLine(a, o.currencies === undefined ? ["GBP", "EUR"] : o.currencies);
      if (t) txs.push(t);
    }
    cursor = r.cursor ?? null;
    if (!cursor || !(r.activities ?? []).length) break;
  }
  return { txs, count };
}

/** Lines from a Wise statement CSV (downloaded from Wise › Statements): money in and out. */
export function wiseCsvLines(rows: string[][]): WiseTx[] | { error: string } {
  if (rows.length < 2) return { error: "No rows in that file" };
  const h = rows[0].map(x => x.toLowerCase().replace(/[^a-z]/g, ""));
  const col = (...names: string[]) => { for (const n of names) { const i = h.indexOf(n); if (i >= 0) return i; } return -1; };
  const id = col("transferwiseid", "id", "transactionid"), date = col("date", "createdon", "datetime"), amount = col("amount"), currency = col("currency");
  const payer = col("payername", "from", "sendername"), payee = col("payeename", "to", "recipientname"), merchant = col("merchant"), ref = col("paymentreference", "reference"), desc = col("description", "details");
  const ttype = col("transactiondetailstype", "transactiontype", "type");
  const csvKind = (t: string) => { const x = t.toUpperCase(); return /CARD/.test(x) ? "card" : /DIRECT_?DEBIT/.test(x) ? "direct_debit" : /FEE|CHARGE/.test(x) ? "fee" : /TRANSFER/.test(x) ? "transfer" : "other"; };
  const cell = (r: string[], i: number) => i >= 0 ? (r[i] ?? "").trim() || null : null;
  if (id < 0 || date < 0 || amount < 0 || currency < 0) return { error: "That doesn't look like a Wise statement CSV (it needs the ID, Date, Amount and Currency columns)" };
  const dateOf = (s: string) => { const t = s.trim(); const m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/); return m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], 12)) : new Date(t); };
  const out: WiseTx[] = [];
  for (const r of rows.slice(1)) {
    const amt = Number((r[amount] ?? "").replace(/[,\s£€$]/g, ""));
    const d = dateOf(r[date] ?? "");
    if (!amt || isNaN(amt) || !r[id]?.trim() || isNaN(d.getTime())) continue;
    if (/^(BALANCE|CONVERSION)/i.test(r[id].trim()) && ttype >= 0 && /CONVERSION|BALANCE/i.test(r[ttype] ?? "")) continue; // between our own balances
    const isOut = amt < 0;
    out.push({ externalId: r[id].trim(), currency: (r[currency] ?? "").trim().toUpperCase(), date: d, amount: Math.round(Math.abs(amt) * 100) / 100,
      counterparty: isOut ? (cell(r, merchant) ?? cell(r, payee)) : cell(r, payer), reference: cell(r, ref), description: cell(r, desc),
      direction: isOut ? "out" : "in", kind: isOut ? csvKind(ttype >= 0 ? r[ttype] ?? "" : `${r[desc] ?? ""} ${r[id]}`) : null });
  }
  return out;
}

// ── Matching money in to invoices ──────────────────────────────────────────────────────────────────
export type OpenInv = { id: number; number: string; party: string; left: number; clientName: string | null; accountRef: string | null; entityId?: number | null };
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

// ── Matching money out (13 Dec 2026) ──────────────────────────────────────────────────────────────────
export type OpenBill = { id: number; ref: string; party: string; left: number; gross: number; paid: boolean; entityId?: number | null };
export type SpentExp = { id: number; label: string; gross: number; date: Date | null; supplier: string | null; paid: boolean };
export type OutSuggestion = { kind: "invoice" | "expense"; id: number; label: string; amount: number; already: boolean; score: number; why: string[] };

/** Supplier invoices a transfer out might pay, and expenses a card payment might be, best first.
 *  An invoice already paid in full (say through a payment run) can still match: it's then just ticked off. */
export function suggestOut(line: { amount: number; date: Date; counterparty: string | null; reference: string | null; description: string | null; kind?: string | null }, bills: OpenBill[], exps: SpentExp[], max = 3): OutSuggestion[] {
  const text = `${line.reference ?? ""} ${line.description ?? ""}`.toLowerCase();
  const payee = new Set(words(line.counterparty ?? ""));
  const named = (s: string) => payee.size > 0 && words(s).some(w => payee.has(w));
  const out: OutSuggestion[] = [];
  for (const b of bills) {
    const why: string[] = []; let score = 0;
    const want = b.paid ? b.gross : b.left;
    const ref = b.ref.toLowerCase();
    if (ref.length >= 3 && text.includes(ref)) { score += 50; why.push(`${b.ref} in the reference`); }
    if (Math.abs(want - line.amount) < 0.005) { score += 35; why.push(b.paid ? "same amount (already paid)" : "same amount as is owed"); }
    if (named(b.party)) { score += 35; why.push("payee's name matches"); }
    if ((score >= 35 && why.length > 1) || score >= 50) out.push({ kind: "invoice", id: b.id, label: `${b.ref} · ${b.party}`, amount: want, already: b.paid, score, why });
  }
  for (const e of exps) {
    const why: string[] = []; let score = 0;
    if (Math.abs(e.gross - line.amount) < 0.005) { score += 45; why.push("same amount"); }
    if (e.date) {
      const days = Math.abs(e.date.getTime() - line.date.getTime()) / 86400000;
      if (days <= 3) { score += 30; why.push("within 3 days"); } else if (days <= 10) { score += 10; why.push("within 10 days"); }
    }
    if (e.supplier && named(e.supplier)) { score += 25; why.push("shop's name matches"); }
    if (line.kind === "card") score += 5;
    if (score >= 55) out.push({ kind: "expense", id: e.id, label: e.label, amount: e.gross, already: e.paid, score, why });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, max);
}

/** The usual coding for a payee, by its name in lower case. */
export const payeeKey = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 120);

// ── Balances (13 Dec 2026): read without a person's check, so cash flow can start from the real figure ──
/** What's in each of the business account's balances now. */
/** The account's balances: its currency balances and its jars (savings), each with a name for jars. */
export async function wiseBalances(o: { token: string; privateKey: string | null; fetch: Fetch; base?: string; profileId?: number }): Promise<{ currency: string; value: number; jar?: string | null }[]> {
  let profileId = o.profileId;
  if (!profileId) {
    const ps = await wiseGet("/v2/profiles", o) as Profile[];
    profileId = (ps.find(p => p.type?.toUpperCase() === "BUSINESS") ?? ps[0])?.id;
    if (!profileId) throw new Error("No Wise profile found for that token");
  }
  const list = await wiseGet(`/v4/profiles/${profileId}/balances?types=STANDARD,SAVINGS`, o) as { currency: string; type?: string; name?: string | null; amount?: { value?: number; currency?: string } }[];
  return list.filter(b => typeof b.amount?.value === "number").map(b => ({ currency: b.currency, value: Math.round(b.amount!.value! * 100) / 100, jar: b.type === "SAVINGS" ? (b.name || "Jar") : null }));
}
