// Client fields from a request body. Only keys the body sends are changed, so ticking "target
// account" can't wipe the billing details.
export function clientData(body: Record<string, unknown>) {
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k);
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const d: Record<string, unknown> = {};
  if (has("name") && text(body.name)) d.name = text(body.name);
  if (has("type") && text(body.type)) d.type = text(body.type);
  for (const k of ["website", "address", "notes", "billingName", "billingAddress", "targetSource"]) if (has(k)) d[k] = text(body[k]);
  // Billing email: one address or several, separated by commas (12 Dec 2026); invoices and statements go to them all
  if (has("billingEmail")) d.billingEmail = emailList(body.billingEmail);
  // Payment terms in days for our invoices (blank = 30), 6 Dec 2026
  if (has("paymentTermsDays")) { const v = body.paymentTermsDays; const n = Number(v); d.paymentTermsDays = v !== null && v !== "" && Number.isInteger(n) && n >= 0 && n <= 365 ? n : null; }
  // Sage 50 account code, printed on invoices (6 Dec 2026)
  if (has("accountRef")) { const r = text(body.accountRef); d.accountRef = r ? r.toUpperCase().replace(/\s+/g, "").slice(0, 16) : null; }
  // Companies House number (13 Dec 2026): 8 characters, e.g. 02203926 or SC123456
  if (has("companyNumber")) d.companyNumber = companyNumberOf(body.companyNumber);
  // Companies House check (13 Dec 2026): true marks it checked (or not on Companies House)
  if (has("chChecked")) d.chCheckedAt = body.chChecked === true ? new Date() : null;
  // Archive (13 Dec 2026): true hides them from the list and pickers, false brings them back
  if (has("archived")) d.archivedAt = body.archived === true || body.archived === "true" ? new Date() : null;
  if (has("targetAccount")) d.targetAccount = body.targetAccount === true || body.targetAccount === "true";
  if (has("targetOwnerId")) { const n = Number(body.targetOwnerId); d.targetOwnerId = body.targetOwnerId && Number.isInteger(n) ? n : null; }
  return d;
}

/** A sales invoice belongs to a client when its party matches the client's name or billing name. */
export const sameParty = (party: string, names: (string | null | undefined)[]) =>
  names.some(n => n && n.trim().toLowerCase() === party.trim().toLowerCase());

/** "a@x.com; b@y.com" → "a@x.com, b@y.com" (at most 5, no repeats); null if empty. */
export function emailList(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const seen = new Set<string>();
  const out = v.split(/[,;\s]+/).map(s => s.trim()).filter(s => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase())).slice(0, 5);
  return out.length ? out.join(", ") : null;
}
/** The addresses in a billing email field, one by one. */
export const emailsOf = (v: string | null | undefined) => (v ?? "").split(/[,;\s]+/).map(s => s.trim()).filter(Boolean);

/** A Companies House number, tidied: capitals, no spaces, padded to 8 (2203926 → 02203926); null if it isn't one. */
export function companyNumberOf(v: unknown): string | null {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const s = String(v).toUpperCase().replace(/\s+/g, "");
  if (/^\d{1,8}$/.test(s)) return s.padStart(8, "0");
  return /^[A-Z]{2}\d{6}$/.test(s) ? s : null;
}
