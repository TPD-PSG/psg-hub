// The Clients list's figures (13 Dec 2026): the plain rules, no database, so tests call them directly.

/** The start of the financial year (1 April) that a date falls in. */
export function fyStart(d: Date): Date {
  const y = d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  return new Date(Date.UTC(y, 3, 1));
}
/** "2026/27" for the year starting 1 April 2026. */
export const fyLabel = (start: Date) => `${start.getUTCFullYear()}/${String((start.getUTCFullYear() + 1) % 100).padStart(2, "0")}`;

export type WorkItem = { kind: "production" | "job"; id: number; name: string; start: Date | null; end: Date | null };
export type WorkRef = { kind: "production" | "job"; id: number; name: string; date: string };

/** Their latest work (started on or before today, latest first) and their next (starting after today, soonest first). */
export function workAround(items: WorkItem[], today = new Date()): { last: WorkRef | null; next: WorkRef | null } {
  const t = today.getTime();
  let last: WorkItem | null = null, next: WorkItem | null = null;
  for (const i of items) {
    const s = i.start ?? i.end;
    if (!s) continue;
    if (s.getTime() > t) { if (!next || s < (next.start ?? next.end)!) next = i; }
    else if (!last || s > (last.start ?? last.end)!) last = i;
  }
  const ref = (i: WorkItem | null): WorkRef | null => i && { kind: i.kind, id: i.id, name: i.name, date: (i.start ?? i.end)!.toISOString() };
  return { last: ref(last), next: ref(next) };
}

/** What's missing for invoicing: billing email, an address, a Sage code, a company number. */
export function missingOf(c: { billingEmail?: string | null; billingAddress?: string | null; address?: string | null; accountRef?: string | null; companyNumber?: string | null }): string[] {
  const out: string[] = [];
  if (!c.billingEmail?.trim()) out.push("billing email");
  if (!c.billingAddress?.trim() && !c.address?.trim()) out.push("address");
  if (!c.accountRef?.trim()) out.push("Sage code");
  if (!c.companyNumber?.trim()) out.push("company number");
  return out;
}

/** An invoice's net in a year's sales: credit notes take away. */
export const salesNet = (i: { kind: string; netAmount: number }) => (i.kind === "credit" ? -Math.abs(i.netAmount) : i.netAmount);
