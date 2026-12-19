// Events stage 5.2 (19 Dec 2026): which alerts are due for an event (Teams as well as the Hub and email, as each
// person chooses in My notifications). Pure rules, shared with the tests.
import { certSummary, checklistDue } from "./eventsCore.ts";

/** Supplier invoices waiting on the client for this many days or more get a nudge to the events team. */
export const WAIT_DAYS = 2;
/** Booked suppliers' certificates are checked from this many days before the build. */
export const CERT_DAYS = 21;
const DAY = 864e5;
const day = (d: Date | string) => Date.parse(`${(typeof d === "string" ? d : d.toISOString()).slice(0, 10)}T00:00:00Z`);

/** Checklist items past their date and not done. */
export function overdueItems(items: { id: number; title: string; weeks: number; dueDate: Date | string | null; doneAt: Date | string | null }[], build: Date | string | null, today: string) {
  return items.filter(i => { if (i.doneAt) return false; const d = checklistDue(build, i.weeks, i.dueDate); return !!d && day(d) < day(today); }).map(i => ({ id: i.id, title: i.title, key: `check:${i.id}` }));
}

/** Supplier invoices the client hasn't approved after WAIT_DAYS. */
export function waitingTooLong(pays: { id: number; payee: string; amount: number; status: string; createdAt: Date | string }[], today: string) {
  return pays.filter(p => p.status === "client" && day(today) - day(p.createdAt) >= WAIT_DAYS * DAY).map(p => ({ ...p, key: `wait:${p.id}` }));
}

/** Booked suppliers with a certificate missing or expired, once the build is CERT_DAYS away (until the de-rig). */
export function certProblems(build: Date | string | null, end: Date | string | null, suppliers: { id: number; name: string; certs: { kind: string; receivedAt: Date | string | null; expiresAt: Date | string | null }[]; insuranceExpiry: Date | string | null; insuranceCover: string | null }[], today: string) {
  if (!build) return [];
  const t = day(today);
  if (day(build) - t > CERT_DAYS * DAY || (end && day(end) < t)) return [];
  return suppliers.map(s => ({ s, c: certSummary(s.certs, s.insuranceExpiry || s.insuranceCover ? { expiresAt: s.insuranceExpiry } : null, today) }))
    .filter(x => x.c.tone === "bad").map(x => ({ id: x.s.id, name: x.s.name, problem: x.c.label, key: `cert:${x.s.id}:${x.c.label}` }));
}

/** Only what hasn't been sent before. */
export const unsent = <T extends { key: string }>(due: T[], sent: Set<string>) => due.filter(d => !sent.has(d.key));

/** "Book the medics, Traffic plan to SAG and 2 more" */
export function listLine(names: string[], max = 3) {
  return names.length <= max ? names.join(", ") : `${names.slice(0, max).join(", ")} and ${names.length - max} more`;
}
