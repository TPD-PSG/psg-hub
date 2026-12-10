// Group H&S stage 4 (10 Dec 2026): training and tickets, the parts with no database (browser-safe, and
// the tests use them directly). A cell on the matrix is one person × one ticket type:
//   ok        in date (or no expiry)
//   expiring  runs out within 60 days
//   expired   ran out
//   need      needed (by their company or a skill they're rated on) and missing or expired
//   none      not held, not needed
// The best ticket wins: one in date beats one expired; the latest expiry beats an earlier one.

export const TICKET_WARN_DAYS = 60;
export type CellState = "ok" | "expiring" | "expired" | "need" | "none";
export const CELL_LABEL: Record<CellState, string> = { ok: "✓", expiring: "Exp.", expired: "Expired", need: "Need", none: "–" };

export type TicketType = { id: number; name: string; kinds: string; words: string };
export type HeldTicket = { typeId: number; expiresAt: string | null; title: string; source: "crew" | "staff"; id: number };

export const splitList = (s: string) => s.split(",").map(x => x.trim().toLowerCase()).filter(Boolean);

/** The ticket types a crew ticket counts as: by its kind, a word in its title, or a title that is the
 *  type's own name (TWS sign-up form, 10 Dec 2026: "Forklift (from sign-up, card not seen yet)"). */
export function typesFor(q: { kind: string; title: string | null }, types: TicketType[]): number[] {
  const title = (q.title ?? "").toLowerCase();
  const named = (n: string) => { const x = n.trim().toLowerCase(); return !!x && (title === x || title.startsWith(`${x} (`)); };
  return types.filter(t => splitList(t.kinds).includes(q.kind) || splitList(t.words).some(w => title.includes(w)) || named(t.name)).map(t => t.id);
}

const ukDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);
/** Days from today (UK) to the expiry day; a ticket is good for the whole of its expiry day. */
export function daysLeft(expiresAt: string | null, now = new Date()): number | null {
  if (!expiresAt) return null;
  return Math.round((Date.parse(`${expiresAt.slice(0, 10)}T00:00:00Z`) - Date.parse(`${ukDay(now)}T00:00:00Z`)) / 86_400_000);
}

/** The ticket that counts for one type: in date first, then the latest expiry (no expiry = forever). */
export function bestTicket<T extends { expiresAt: string | null }>(tickets: T[]): T | null {
  const key = (t: T) => (t.expiresAt ? Date.parse(t.expiresAt) : Infinity);
  return tickets.reduce<T | null>((best, t) => (!best || key(t) > key(best) ? t : best), null);
}

export function cellState(ticket: { expiresAt: string | null } | null, needed: boolean, now = new Date()): CellState {
  if (!ticket) return needed ? "need" : "none";
  const left = daysLeft(ticket.expiresAt, now);
  if (left !== null && left < 0) return needed ? "need" : "expired";
  return left !== null && left <= TICKET_WARN_DAYS ? "expiring" : "ok";
}

/** Holds a ticket of this type that is good up to and including `lastDay` (YYYY-MM-DD)? */
export function goodUntil(tickets: { expiresAt: string | null }[], lastDay: string): boolean {
  return tickets.some(t => !t.expiresAt || t.expiresAt.slice(0, 10) >= lastDay.slice(0, 10));
}

/** Why someone can't be booked on a role: the ticket types they're missing (or that run out too soon). */
export function ticketGapLine(name: string, role: string, missing: { name: string; ranOut: string | null }[]): string {
  const parts = missing.map(m => (m.ranOut ? `${m.name} (runs out ${m.ranOut})` : m.name));
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
  return `${name} has no in-date ${list} ticket for the days booked, and ${role} needs ${missing.length > 1 ? "them" : "it"}`;
}

/** The person's companies, as H&S company codes, from what the Hub already knows about them. */
export function crewCompanies(worksFor: string): string[] {
  return worksFor === "tws" ? ["TWS"] : worksFor === "both" ? ["REN", "TWS"] : ["REN"];
}

export function cleanTypeInput(b: Record<string, unknown>): { error: string } | { name: string; kinds: string; words: string } {
  const name = typeof b.name === "string" ? b.name.trim().slice(0, 60) : "";
  if (!name) return { error: "Give the ticket a name" };
  const tidy = (v: unknown) => (typeof v === "string" ? splitList(v).join(", ").slice(0, 300) : "");
  return { name, kinds: tidy(b.kinds), words: tidy(b.words) };
}
