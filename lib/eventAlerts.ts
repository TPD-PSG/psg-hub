// Events stage 5.2 (19 Dec 2026): the events team's alerts that come from a daily look (checklist items overdue,
// booked suppliers' certificates missing, supplier invoices still waiting on the client). Each goes once, to the
// events lead and the event's team; Finance also hear about invoices waiting.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { londonToday } from "@/lib/today";
import { eventTeamIds } from "@/lib/eventClient";
import { financeUserIds } from "@/lib/eventFeeWarn";
import { certProblems, listLine, overdueItems, unsent, waitingTooLong } from "@/lib/eventAlertsCore";

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function runEventAlerts(): Promise<number> {
  const today = londonToday();
  const events = await prisma.eventRecord.findMany({
    where: { status: { in: ["pencilled", "confirmed", "live", "wrap"] }, production: { archived: false } },
    select: {
      id: true, status: true, liveEnd: true,
      alertsSent: { select: { key: true } },
      checklist: { select: { id: true, title: true, weeks: true, dueDate: true, doneAt: true } },
      fundPayments: { where: { status: "client" }, select: { id: true, payee: true, amount: true, status: true, createdAt: true } },
      bookings: { where: { status: "booked", supplierId: { not: null } }, select: { supplier: { select: { id: true, name: true, insuranceExpiry: true, insuranceCover: true, certificates: { select: { kind: true, receivedAt: true, expiresAt: true } } } } } },
      production: { select: { name: true, startDate: true, endDate: true } },
    },
  });
  let sent = 0;
  let finance: number[] | null = null;
  for (const e of events) {
    const done = new Set(e.alertsSent.map(a => a.key));
    const name = e.production.name;
    const link = (s: string) => `/events/${e.id}?section=${s}`;
    const check = e.status === "wrap" ? [] : unsent(overdueItems(e.checklist, e.production.startDate, today), done);
    const wait = unsent(waitingTooLong(e.fundPayments, today), done);
    const suppliers = [...new Map(e.bookings.map(b => b.supplier!).map(s => [s.id, { id: s.id, name: s.name, insuranceExpiry: s.insuranceExpiry, insuranceCover: s.insuranceCover, certs: s.certificates }])).values()];
    const certs = e.status === "pencilled" || e.status === "wrap" ? [] : unsent(certProblems(e.production.startDate, e.production.endDate ?? e.liveEnd, suppliers, today), done);
    if (!check.length && !wait.length && !certs.length) continue;
    // Claim them first, so two runs at once can't both send
    const keys = [...check, ...wait, ...certs].map(x => x.key);
    const claimed = await prisma.eventAlert.createMany({ data: keys.map(key => ({ eventRecordId: e.id, key })) }).catch(() => null);
    if (!claimed) continue;
    const team = await eventTeamIds(e.id);
    if (check.length) await notify(team, { kind: "event_checklist_overdue", title: `${check.length === 1 ? "A checklist item is" : `${check.length} checklist items are`} overdue: ${name}`.slice(0, 160), body: listLine(check.map(c => c.title)), link: link("checklist") });
    if (certs.length) await notify(team, { kind: "event_certs_missing", title: `Supplier certificates: ${name}`.slice(0, 160), body: listLine(certs.map(c => `${c.name} (${c.problem})`)), link: link("suppliers") });
    if (wait.length) {
      finance ??= await financeUserIds();
      await notify([...new Set([...team, ...finance])], { kind: "event_funds_waiting", title: `Still waiting on the client: ${name}`.slice(0, 160), body: `${wait.length === 1 ? "A supplier invoice has" : `${wait.length} supplier invoices have`} waited for the client's approval for two days or more: ${listLine(wait.map(w => `${w.payee} ${gbp(w.amount)}`))}.`, link: link("funds") });
    }
    sent += keys.length;
  }
  return sent;
}
