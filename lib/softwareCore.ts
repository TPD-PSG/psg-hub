// Assets stage 6 (15 Dec 2026): software and subscriptions, the plain rules.
export const SW_STATUS = { keep: "Keep", trial: "On trial", cancel_after: "Cancel after switch-off", cancelled: "Cancelled" } as const;
export type SwStatus = keyof typeof SW_STATUS;
export const isSwStatus = (s: unknown): s is SwStatus => typeof s === "string" && s in SW_STATUS;
export const PERIODS = { month: "a month", year: "a year" } as const;
export const RENEWAL_WARN_DAYS = 30;

export class SoftwareInputError extends Error {}

/** The paid tools named in the plan, put in once so each only needs its dates, cost and owner. */
export const STARTING_LIST: { name: string; vendor?: string; status: SwStatus; cancelAfter?: string }[] = [
  { name: "Flex", vendor: "Flex Rental Solutions", status: "cancel_after", cancelAfter: "Rentals moved onto the Hub (Replace Flex)" },
  { name: "TeamTrack", status: "cancel_after", cancelAfter: "Crewing moved onto the Hub (Replace TeamTrack)" },
  { name: "Sage HR", vendor: "Sage", status: "cancel_after", cancelAfter: "Recruitment and People in the Hub" },
  { name: "SocialPilot", status: "keep" },
  { name: "Microsoft 365", vendor: "Microsoft", status: "keep" },
  { name: "Sage 50", vendor: "Sage", status: "keep" },
  { name: "Hub hosting (Railway)", vendor: "Railway", status: "keep" },
  { name: "DigitalOcean (Night Run, Stagecycle)", vendor: "DigitalOcean", status: "keep" },
  { name: "Domains", status: "keep" },
  { name: "Shopify", vendor: "Shopify", status: "keep" },
];

const txt = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) || null : null);
const day = (v: unknown) => {
  if (v == null || v === "") return null;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new SoftwareInputError("Dates are day, month and year");
  return new Date(`${v}T00:00:00Z`);
};

/** A tool's details from a form. `partial` = a change (only what was sent). Cost only when `money`. */
export function parseSoftware(b: Record<string, unknown>, partial: boolean, money: boolean) {
  const out: Record<string, unknown> = {};
  const has = (k: string) => !partial || b[k] !== undefined;
  if (has("name")) { const n = txt(b.name, 120); if (!n) throw new SoftwareInputError("Give it a name"); out.name = n; }
  if (has("vendor")) out.vendor = txt(b.vendor, 120);
  if (has("entityId")) out.entityId = b.entityId == null || b.entityId === "" ? null : Number(b.entityId) || null;
  if (has("supplierId")) out.supplierId = b.supplierId == null || b.supplierId === "" ? null : Number(b.supplierId) || null;
  if (has("ownerId")) out.ownerId = b.ownerId == null || b.ownerId === "" ? null : Number(b.ownerId) || null;
  if (has("renewsOn")) out.renewsOn = day(b.renewsOn);
  if (has("status")) { const s = b.status ?? "keep"; if (!isSwStatus(s)) throw new SoftwareInputError("Pick keep, on trial, cancel after switch-off or cancelled"); out.status = s; }
  if (has("cancelAfter")) out.cancelAfter = txt(b.cancelAfter, 200);
  if (has("url")) { const u = txt(b.url, 300); if (u && !/^https?:\/\//i.test(u)) throw new SoftwareInputError("The web address starts with https://"); out.url = u; }
  if (has("notes")) out.notes = txt(b.notes, 2000);
  if (money) {
    if (has("cost")) {
      if (b.cost == null || b.cost === "") out.cost = null;
      else { const c = Number(String(b.cost).replace(/[£,\s]/g, "")); if (!Number.isFinite(c) || c < 0 || c > 1e7) throw new SoftwareInputError("The cost is a sum of money"); out.cost = Math.round(c * 100) / 100; }
    }
    if (has("period")) { const p = b.period ?? "month"; if (p !== "month" && p !== "year") throw new SoftwareInputError("Monthly or yearly"); out.period = p; }
  }
  if (out.status === "cancel_after" && partial === false && !out.cancelAfter) throw new SoftwareInputError("Say what it's cancelled after (the switch-off)");
  return out;
}

export const monthly = (s: { cost: number | null; period: string }) => (s.cost == null ? null : s.period === "year" ? Math.round((s.cost / 12) * 100) / 100 : s.cost);

/** passed (needs the next date) · soon (within 30 days) · ok · none (no date yet). */
export function renewalState(renewsOn: Date | string | null, now = new Date()): "passed" | "soon" | "ok" | "none" {
  if (!renewsOn) return "none";
  const d = new Date(renewsOn).getTime(), today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (d < today) return "passed";
  return d - today <= RENEWAL_WARN_DAYS * 864e5 ? "soon" : "ok";
}

export const daysTo = (renewsOn: Date | string, now = new Date()) => Math.round((new Date(renewsOn).getTime() - Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) / 864e5);
