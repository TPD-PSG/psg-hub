// Events stage 5.3 (19 Dec 2026): the facts Claude gets for one event. Only sections the asker's events role sees go
// in (a PM gets no client funds or contract; Finance no run sheets), and never anyone's private details.
import { prisma } from "@/lib/prisma";
import { eventsRules } from "@/lib/eventSettings";
import { roleSees, typeLabel, checklistDue, type EventsRole } from "@/lib/eventsCore";
import { readWrapJson } from "@/lib/eventWrapCore";
import { eventFeeWarning } from "@/lib/eventFeeWarn";
import { certProblems, overdueItems, waitingTooLong } from "@/lib/eventAlertsCore";
import { factText } from "@/lib/eventClaudeCore";
import { londonToday } from "@/lib/today";

const d = (x: Date | string | null | undefined) => (x ? new Date(x).toISOString().slice(0, 10) : null);
const json = <T,>(s: string | null | undefined, f: T): T => { try { return s ? (JSON.parse(s) as T) : f; } catch { return f; } };
const gbp = (n: number | null | undefined) => (n == null ? null : `£${Math.round(n).toLocaleString("en-GB")}`);

export async function eventFacts(eventId: number, role: EventsRole | null) {
  const rules = await eventsRules();
  const sees = (k: string) => roleSees(role, k, rules);
  const today = londonToday();
  const e = await prisma.eventRecord.findUnique({
    where: { id: eventId },
    include: {
      production: { select: { name: true, venue: true, startDate: true, endDate: true, venueRef: { select: { name: true, city: true, postcode: true } }, bdClient: { select: { name: true } } } },
      checklist: { orderBy: [{ weeks: "desc" }, { sortOrder: "asc" }], select: { id: true, title: true, weeks: true, who: true, dueDate: true, doneAt: true } },
      bookings: { where: { status: { not: "cancelled" } }, select: { what: true, status: true, arriveAt: true, leaveAt: true, supplierName: true, supplier: { select: { id: true, name: true, insuranceExpiry: true, insuranceCover: true, certificates: { select: { kind: true, receivedAt: true, expiresAt: true, windLimitMph: true } } } } } },
      licences: { select: { what: true, status: true, date: true, reference: true } },
      runSheets: { orderBy: { day: "asc" }, select: { day: true, rows: true, status: true } },
      issues: { select: { day: true, time: true, text: true, status: true } },
      ratings: { select: { kind: true, name: true, score: true, note: true } },
      fundPayments: { where: { status: "client" }, select: { id: true, payee: true, amount: true, status: true, createdAt: true } },
      sites: { where: { status: { not: "cancelled" } }, orderBy: { day: "asc" }, select: { day: true, site: true, status: true } },
    },
  });
  if (!e) return null;
  const p = e.production;
  const team = json<{ role: string; name?: string | null; status?: string }[]>(e.teamRoles, []);
  const emp = json<{ title: string; status: string; note?: string }[]>(e.emp, []);
  const numbers = json<Record<string, unknown>>(e.safetyNumbers, {});
  const lineup = json<unknown>(e.lineup, null);
  const radio = json<{ ch: string; label: string }[]>(e.radioChannels, []);
  const w = readWrapJson(e.wrap);
  const fee = sees("budget") || sees("overview") ? await eventFeeWarning(e.id) : null;
  const suppliers = [...new Map(e.bookings.filter(b => b.supplier).map(b => [b.supplier!.id, { id: b.supplier!.id, name: b.supplier!.name, insuranceExpiry: b.supplier!.insuranceExpiry, insuranceCover: b.supplier!.insuranceCover, certs: b.supplier!.certificates }])).values()];
  const holds = await prisma.eventVenueHold.findMany({ where: { eventRecordId: e.id, status: "held" }, select: { venueName: true, expiresAt: true } });
  const late = overdueItems(e.checklist, p.startDate, today);
  const certs = certProblems(p.startDate, p.endDate ?? e.liveEnd, suppliers, today);

  return factText([
    { title: "Event", lines: [
      `${p.name} · ${typeLabel(e.eventType)} · status ${e.status}`,
      `Client: ${p.bdClient?.name ?? "[not set]"}${e.contactName ? ` (contact ${e.contactName})` : ""}${e.bookedVia ? `, booked via ${e.bookedVia}` : ""}`,
      `Place: ${p.venueRef ? [p.venueRef.name, p.venueRef.city, p.venueRef.postcode].filter(Boolean).join(", ") : p.venue ?? "[not set]"}`,
      `Build ${d(p.startDate) ?? "[not set]"} · live ${d(e.liveStart) ?? "?"} to ${d(e.liveEnd) ?? "?"} · de-rig to ${d(p.endDate) ?? "[not set]"}`,
      e.capacity ? `Capacity: ${e.capacity}` : null,
      ...e.sites.map(s => `Date and site: ${s.day} ${s.site} (${s.status})`),
    ] },
    { title: "Team (roles)", lines: team.map(t => `${t.role}: ${t.name ?? "[to book]"}${t.status ? ` (${t.status})` : ""}`) },
    sees("checklist") ? { title: "Checklist", lines: e.checklist.map(i => `${i.title} · due ${d(checklistDue(p.startDate, i.weeks, i.dueDate)) ?? "?"} · ${i.doneAt ? "done" : late.some(l => l.id === i.id) ? "OVERDUE" : "to do"}${i.who ? ` · ${i.who}` : ""}`) } : { title: "", lines: [] },
    sees("suppliers") ? { title: "Suppliers and kit", lines: e.bookings.map(b => `${b.what}: ${b.supplier?.name ?? b.supplierName ?? "[supplier to book]"} · ${b.status}${b.arriveAt ? ` · arrives ${b.arriveAt.toISOString().slice(0, 16).replace("T", " ")}` : ""}${b.leaveAt ? ` · leaves ${b.leaveAt.toISOString().slice(0, 16).replace("T", " ")}` : ""}`).concat(suppliers.flatMap(s => s.certs.filter(c => c.windLimitMph).map(c => `${s.name} wind limit ${c.windLimitMph} mph (${c.kind})`))) } : { title: "", lines: [] },
    sees("suppliers") ? { title: "Supplier certificates missing or expired", lines: certs.map(c => `${c.name}: ${c.problem}`) } : { title: "", lines: [] },
    sees("safety") ? { title: "Event management plan parts", lines: emp.map(x => `${x.title}: ${x.status}${x.note ? ` (${x.note.slice(0, 200)})` : ""}`) } : { title: "", lines: [] },
    sees("safety") ? { title: "Safety numbers", lines: Object.entries(numbers).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v).slice(0, 300) : String(v)}`) } : { title: "", lines: [] },
    sees("safety") ? { title: "Licences and dates", lines: e.licences.map(l => `${l.what}: ${l.status}${l.date ? ` · ${d(l.date)}` : ""}${l.reference ? ` · ref ${l.reference}` : ""}`) } : { title: "", lines: [] },
    sees("onday") ? { title: "Run sheets", lines: e.runSheets.flatMap(r => [`${r.day} (${r.status})`, ...json<{ time: string; what: string; where?: string; who?: string }[]>(r.rows, []).slice(0, 40).map(x => `  ${x.time} ${x.what}${x.where ? ` – ${x.where}` : ""}${x.who ? ` – ${x.who}` : ""}`)]) } : { title: "", lines: [] },
    sees("onday") ? { title: "Line-up / programme", lines: lineup ? [JSON.stringify(lineup).slice(0, 2000)] : [] } : { title: "", lines: [] },
    sees("onday") ? { title: "Radio channels", lines: radio.map(r => `Ch ${r.ch}: ${r.label}`) } : { title: "", lines: [] },
    sees("onday") ? { title: "Site log issues", lines: e.issues.slice(-30).map(i => `${i.day} ${i.time} ${i.text.slice(0, 160)} (${i.status})`) } : { title: "", lines: [] },
    { title: "Money", lines: [
      sees("budget") ? `Event value (fee): ${gbp(e.value) ?? "[not set]"}${e.marginTarget != null ? ` · margin target ${e.marginTarget}%` : ""}` : null,
      fee ? `Fee: ${fee.text}` : null,
      ...(sees("funds") ? waitingTooLong(e.fundPayments, today).map(x => `Supplier invoice waiting on the client: ${x.payee} ${gbp(x.amount)} since ${d(x.createdAt)}`) : []),
      ...(sees("funds") ? e.fundPayments.filter(x => !waitingTooLong([x], today).length).map(x => `Supplier invoice with the client to approve: ${x.payee} ${gbp(x.amount)}`) : []),
    ] },
    { title: "Venue holds", lines: holds.map(h => `${h.venueName} held until ${d(h.expiresAt) ?? "?"}`) },
    sees("wrap") ? { title: "Wrap-up and debrief", lines: [
      w.clientScore != null ? `Client score ${w.clientScore}/10` : null, e.closeMargin != null ? `Margin at close ${e.closeMargin}%` : null,
      w.wentWell ? `Went well: ${w.wentWell}` : null, w.changeNext ? `To change: ${w.changeNext}` : null, w.damage ? `Damage or losses: ${w.damage}` : null,
      w.testimonial ? `Testimonial: ${w.testimonial}` : null,
      ...e.ratings.map(r => `Rating: ${r.name} (${r.kind}) ${r.score}/5${r.note ? ` – ${r.note}` : ""}`),
    ] } : { title: "", lines: [] },
  ]);
}
