// Crew expenses (6 Dec 2026): the rules, free of the database so tests can check them.
//   A claim is a train fare, mileage or another cost. Mileage is worked out here (miles × rate, both
//   ways for a return trip); everything else needs a receipt. The client is recharged the total
//   plus 2.5%. Both rates are Hub settings an admin can change.

export const KINDS = ["train", "mileage", "other"] as const;
export type ExpenseKind = (typeof KINDS)[number];
export const KIND_LABEL: Record<ExpenseKind, string> = { train: "Train", mileage: "Mileage", other: "Other expense" };
export const STATUSES = ["submitted", "approved", "queried", "rejected"] as const;
export type ExpenseStatus = (typeof STATUSES)[number];
export const STATUS_LABEL: Record<ExpenseStatus, string> = { submitted: "Waiting to be checked", approved: "Approved", queried: "Queried", rejected: "Not approved" };

export const DEFAULT_MILE_RATE = 0.55;
export const DEFAULT_RECHARGE_PCT = 2.5;
export const RECEIPT_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
export const MAX_RECEIPT_BYTES = 8 * 1024 * 1024;

const round2 = (n: number) => Math.round(n * 100) / 100;
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, max) : null);

/** Mileage: miles one way × the rate, twice for a return. */
export function mileageAmount(miles: number, returnTrip: boolean, rate: number) {
  return round2(miles * (returnTrip ? 2 : 1) * rate);
}

/** What the client is charged for a total: plus the recharge percentage. */
/** The first part of a UK postcode ("SW19 1AA" → "SW19"; "sw19" → "SW19"), or null. */
export function outwardCode(pc?: string | null): string | null {
  const s = (pc ?? "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return null;
  const full = s.replace(/ /g, "").match(/^([A-Z]{1,2}\d[A-Z\d]?)(\d[A-Z]{2})$/);
  if (full) return full[1];
  const first = s.split(" ")[0];
  return /^[A-Z]{1,2}\d[A-Z\d]?$/.test(first) ? first : null;
}
/** Tidy a postcode typed in (full or just the first part): upper case, one space; "" for none; null if it isn't one. */
export function readPostcode(v: unknown): string | null | "" {
  const s = String(v ?? "").toUpperCase().replace(/\s+/g, " ").trim();
  if (!s) return "";
  const full = s.replace(/ /g, "").match(/^([A-Z]{1,2}\d[A-Z\d]?)(\d[A-Z]{2})$/);
  if (full) return `${full[1]} ${full[2]}`;
  return /^[A-Z]{1,2}\d[A-Z\d]?$/.test(s) ? s : null;
}
/** A full UK postcode found in an address ("1 High St, London SW19 1AA" → "SW19 1AA"), or null. */
export function postcodeInText(text?: string | null): string | null {
  const m = (text ?? "").toUpperCase().match(/\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/);
  return m ? `${m[1]} ${m[2]}` : null;
}
/** Their home postcode (11 Dec 2026): the crew profile's, else the one in their supplier card's address. */
export function homePostcodeOf(c: { homePostcode?: string | null; supplier?: { address: string | null } | null }): { postcode: string | null; from: "crew" | "supplier" | null } {
  if (c.homePostcode) return { postcode: c.homePostcode, from: "crew" };
  const s = postcodeInText(c.supplier?.address);
  return s ? { postcode: s, from: "supplier" } : { postcode: null, from: null };
}
export const isHomePlace = (p?: string | null) => /^\s*home\b/i.test(p ?? "");
export type PlaceVenue = { name: string; city: string | null; postcode: string | null };
/** A place's postcode area for the expenses sheet (11 Dec 2026): what was typed on the claim, else their
 *  home postcode for "Home", else the booking's venue when the place names it or its town. */
export function placeCode(place: string | null | undefined, typed: string | null | undefined, ctx: { home: string | null; venues: PlaceVenue[] }): string | null {
  if (typed) return outwardCode(typed);
  if (!place) return null;
  if (/\(\s*[A-Z]{1,2}\d[A-Z\d]?\b/i.test(place)) return null; // already written in, e.g. "Home (NG7)"
  if (isHomePlace(place)) return outwardCode(ctx.home);
  const p = place.trim().toLowerCase();
  const codes = new Set(ctx.venues.filter(v => v.postcode && ((v.city && (p.includes(v.city.toLowerCase()) || v.city.toLowerCase().includes(p))) || v.name.toLowerCase().includes(p) || p.includes(v.name.toLowerCase())))
    .map(v => outwardCode(v.postcode)).filter((c): c is string => !!c));
  return codes.size === 1 ? [...codes][0] : null;
}

/** What a claim is charged to the client before the recharge (11 Dec 2026): mileage at the Hub's rate
 *  (a freelancer may invoice it at less, and is paid what they invoiced), anything else as paid. */
export function chargeOf(e: { kind: string; amount: number; miles?: number | null; returnTrip?: boolean | null; mileRate?: number | null }) {
  return e.kind === "mileage" && e.miles && e.mileRate ? mileageAmount(e.miles, !!e.returnTrip, e.mileRate) : e.amount;
}

export function recharge(total: number, pct: number) {
  // in pennies and tenths of a percent, so a half penny rounds up as in Excel (214.60 + 2.5% = 219.97)
  return Math.round((Math.round(total * 100) * Math.round(1000 + pct * 10)) / 1000) / 100;
}

/** The job number a claim is grouped and printed under. A Flex job number typed by staff (on the
 *  claim, its crew job or its hire) wins while Flex is still in use; otherwise it's the Hub's own
 *  number: the hire's (H-2026-001) or the show's job (J-2026-407). Once Flex is gone, the Hub's
 *  numbers simply take over. */
export function projectNumberOf(e: {
  flexNumber?: string | null;
  offer?: { job?: { flexNumber?: string | null; hire?: { flexNumber?: string | null; number?: string | null } | null } | null } | null;
  hire?: { flexNumber?: string | null; number?: string | null } | null;
  production?: { job?: { number?: string | null } | null } | null;
}) {
  const hire = e.offer?.job?.hire ?? e.hire;
  return e.flexNumber?.trim() || e.offer?.job?.flexNumber?.trim() || hire?.flexNumber?.trim()
    || hire?.number?.trim() || e.production?.job?.number?.trim() || null;
}

/** A Flex job number as typed: digits, dashes and letters, e.g. 26-3300. */
export function readFlexNumber(v: unknown): { value: string | null } | { error: string } {
  if (v == null || v === "") return { value: null };
  const s = typeof v === "string" ? v.trim().toUpperCase() : "";
  if (!s) return { value: null };
  if (!/^[A-Z0-9][A-Z0-9 /-]{0,19}$/.test(s)) return { error: "A Flex job number is like 26-3300" };
  return { value: s };
}

export type ClaimFields = {
  kind: ExpenseKind; description: string; shift: string | null; date: Date | null;
  fromPlace: string | null; toPlace: string | null; miles: number | null; returnTrip: boolean; mileRate: number | null; amount: number;
};

/** Check and tidy a claim. Mileage works out its own amount; other kinds need an amount (and a
 *  receipt, checked where the file is read: `needsReceipt`). */
export function readClaim(b: Record<string, unknown>, rate: number): { data: ClaimFields } | { error: string } {
  const kind = b.kind as ExpenseKind;
  if (!KINDS.includes(kind)) return { error: "Choose train, mileage or another expense" };
  const shift = text(b.shift, 80);
  let date: Date | null = null;
  if (b.date != null && b.date !== "") {
    if (typeof b.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.date) || Number.isNaN(new Date(`${b.date}T00:00:00Z`).getTime())) return { error: "That date isn't right" };
    date = new Date(`${b.date}T00:00:00Z`);
    if (date.getTime() > Date.now() + 86400e3) return { error: "That date is in the future" };
  }
  if (kind === "mileage") {
    const fromPlace = text(b.fromPlace, 120), toPlace = text(b.toPlace, 120);
    const miles = Number(b.miles);
    if (!fromPlace || !toPlace) return { error: "Say where the journey was from and to" };
    if (!Number.isFinite(miles) || miles <= 0 || miles > 2000) return { error: "How many miles, one way?" };
    const returnTrip = b.returnTrip === true;
    const m = round2(miles);
    const description = text(b.description, 200) ?? `${fromPlace} to ${toPlace}${returnTrip ? " and back" : ""} (${m} miles each way)`;
    return { data: { kind, description, shift, date, fromPlace, toPlace, miles: m, returnTrip, mileRate: rate, amount: mileageAmount(m, returnTrip, rate) } };
  }
  const description = text(b.description, 200);
  if (!description) return { error: kind === "train" ? "Say where the train was from and to" : "Say what it was for" };
  const amount = Number(b.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 5000) return { error: "How much was it?" };
  return { data: { kind, description, shift, date, fromPlace: null, toPlace: null, miles: null, returnTrip: false, mileRate: null, amount: round2(amount) } };
}

export const needsReceipt = (kind: ExpenseKind) => kind !== "mileage";

/** A receipt sent as a data URL: a picture or a PDF, up to 8 MB, checked by its first bytes too. */
export function readReceipt(raw: unknown): { file: { name: string; mime: string; buffer: Buffer } | null } | { error: string } {
  if (raw == null) return { file: null };
  const r = raw as { dataUrl?: unknown; name?: unknown };
  const m = typeof r?.dataUrl === "string" ? /^data:([a-z/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(r.dataUrl) : null;
  if (!m || !RECEIPT_TYPES.has(m[1])) return { error: "Receipts need to be a photo (JPEG, PNG or WebP) or a PDF" };
  const buffer = Buffer.from(m[2], "base64");
  if (buffer.length > MAX_RECEIPT_BYTES) return { error: "That receipt is too big (8 MB at most)" };
  if (!looksLike(m[1], buffer)) return { error: "That file isn't the picture or PDF it says it is" };
  const name = (typeof r.name === "string" && r.name.trim() ? r.name.trim() : "receipt").replace(/[\\/\0]/g, "").slice(0, 120);
  return { file: { name, mime: m[1], buffer } };
}

function looksLike(mime: string, b: Buffer) {
  if (mime === "image/jpeg") return b[0] === 0xff && b[1] === 0xd8;
  if (mime === "image/png") return b.subarray(0, 4).toString("latin1") === "\x89PNG";
  if (mime === "image/webp") return b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP";
  if (mime === "application/pdf") return b.subarray(0, 5).toString("latin1") === "%PDF-";
  return false;
}

/** What crew see of one of their claims (never who checked it, never the recharge). */
export function claimForCrew(e: { id: number; kind: string; description: string; shift: string | null; date: Date | null; amount: number; status: string; checkNote: string | null; receiptName: string | null; createdAt: Date }) {
  return {
    id: e.id, kind: e.kind, kindLabel: KIND_LABEL[e.kind as ExpenseKind] ?? e.kind, description: e.description, shift: e.shift,
    date: e.date ? e.date.toISOString().slice(0, 10) : null, amount: e.amount,
    status: e.status, statusLabel: STATUS_LABEL[e.status as ExpenseStatus] ?? e.status, note: e.status === "queried" || e.status === "rejected" ? e.checkNote : null,
    receipt: !!e.receiptName, canRemove: e.status === "submitted" || e.status === "queried", sentAt: e.createdAt.toISOString(),
  };
}
