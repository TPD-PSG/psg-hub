// Crew booking (5 Dec 2026), the rules shared by the server, the pages and the tests. Not everyone
// on a show is booked through PSG: some come through another company (an agency or crewing firm),
// some are engaged direct by the producer. Only people booked via PSG are paid by PSG, at the
// standard pay rate for their position (separate from what a staffing coster charges the producer).

export const BOOKED_VIA = { psg: "Via PSG", company: "Via a company", direct: "Direct with the producer" } as const;
export type BookedVia = keyof typeof BOOKED_VIA;
export const isBookedVia = (v: unknown): v is BookedVia => typeof v === "string" && v in BOOKED_VIA;

/** How someone is booked, checked: a company booking needs the company's name. */
export function cleanBooking(b: Record<string, unknown>): { bookedVia: BookedVia; viaCompany: string | null } | { error: string } {
  const via = b.bookedVia == null || b.bookedVia === "" ? "psg" : b.bookedVia;
  if (!isBookedVia(via)) return { error: "Pick how they're booked: via PSG, via a company or direct" };
  const company = typeof b.viaCompany === "string" ? b.viaCompany.trim().replace(/\s+/g, " ").slice(0, 120) : "";
  if (via === "company" && !company) return { error: "Name the company they're booked through" };
  return { bookedVia: via, viaCompany: via === "company" ? company : null };
}

/** A position as a key for matching pay rates: trimmed, single spaces, lower case. */
export const positionKey = (s: string | null | undefined) => (s ?? "").trim().replace(/\s+/g, " ").toLowerCase();

export type PayRate = { id?: number; position: string; dayRate: number; notes: string | null };

/** The pay rates list as saved: every position named once, each with a day rate of £0 to £10,000. */
export function cleanPayRates(raw: unknown): { data: PayRate[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: "Send the list of pay rates" };
  if (raw.length > 300) return { error: "Up to 300 pay rates" };
  const out: PayRate[] = [];
  const seen = new Set<string>();
  for (const r of raw as Record<string, unknown>[]) {
    const position = typeof r?.position === "string" ? r.position.trim().replace(/\s+/g, " ").slice(0, 80) : "";
    const rateRaw = typeof r?.dayRate === "string" ? r.dayRate.replace(/[£,\s]/g, "") : r?.dayRate;
    if (!position && (rateRaw === "" || rateRaw == null)) continue; // a blank line
    if (!position) return { error: "Give every pay rate a position" };
    const rate = Number(rateRaw);
    if (rateRaw === "" || rateRaw == null || !Number.isFinite(rate) || rate < 0 || rate > 10000) return { error: `${position}: the day rate must be a number from 0 to 10,000` };
    const key = positionKey(position);
    if (seen.has(key)) return { error: `${position} is on the list twice` };
    seen.add(key);
    const notes = typeof r.notes === "string" && r.notes.trim() ? r.notes.trim().slice(0, 300) : null;
    out.push({ position, dayRate: Math.round(rate * 100) / 100, notes });
  }
  return { data: out };
}

/** The standard day rate for a position, if it's on the list. */
export function payRateFor(position: string | null | undefined, rates: Pick<PayRate, "position" | "dayRate">[]): number | null {
  const k = positionKey(position);
  if (!k) return null;
  return rates.find(r => positionKey(r.position) === k)?.dayRate ?? null;
}

/** A short label for the crew list: "Via PSG", "Via Stage Crew Ltd", "Direct". */
export const bookedLabel = (via: string | null | undefined, company?: string | null) =>
  via === "company" ? `Via ${company || "a company"}` : via === "direct" ? "Direct" : "Via PSG";
