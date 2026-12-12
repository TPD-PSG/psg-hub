// Crew jobs move along by themselves (12 Dec 2026, Toby): no kit goes out on a crew-only job, so nobody
// marks it out or back. A confirmed crew job is Out from its first day, and Returned (done) once its last
// day has passed, and whoever set it up is asked to flag it ready to invoice. Only crew jobs (kind "crew") with no kit lines; kit hires are still marked by hand.
import { prisma } from "@/lib/prisma";
import { londonToday } from "@/lib/today";
import { notify } from "@/lib/clientPortal";

const dayStart = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/** Moves crew jobs on to Out or Returned by date. One hire's id checks just that one (after it's saved). */
export async function runCrewJobStatuses(opts: { hireId?: number; now?: Date } = {}) {
  const today = dayStart(londonToday(opts.now));
  const crewOnly = { kind: "crew", lines: { none: {} }, ...(opts.hireId ? { id: opts.hireId } : {}) };
  // Done: the job is over. Whoever set it up is asked to send it to Finance, unless it's flagged or invoiced already
  const ending = await prisma.rentalHire.findMany({ where: { ...crewOnly, status: { in: ["confirmed", "out"] }, returnDate: { lt: today } },
    select: { id: true, number: true, title: true, createdById: true, invoiceId: true, entity: { select: { slug: true } }, _count: { select: { financeFlags: { where: { kind: "invoice" } } } }, financeFlags: { where: { kind: "fees" }, select: { id: true } } } });
  const done = await prisma.rentalHire.updateMany({ where: { id: { in: ending.map(h => h.id) } }, data: { status: "returned" } });
  for (const h of ending) {
    if (h.invoiceId || h._count.financeFlags || !h.createdById) continue;
    // Fees invoiced before the job (12 Dec 2026): only expenses and anything added since are left to invoice
    const feesFirst = h.financeFlags.length > 0;
    await notify([h.createdById], { kind: "crew_job_done", title: feesFirst ? `${h.number} ${h.title} is done: flag its expenses ready to invoice` : `${h.number} ${h.title} is done: flag it ready to invoice`,
      body: feesFirst ? "The crew job's last day has passed and its fees were invoiced before the job. Put any crew expenses on the client's bill, then press Flag expenses and extras to invoice. If there's nothing more, there's nothing to do."
        : "The crew job's last day has passed. Check its charges and crew expenses, then press Flag ready to invoice so Finance invoice it.",
      link: h.entity.slug ? `/spaces/${h.entity.slug}/hires?hire=${h.id}` : null }).catch(() => null);
  }
  const out = await prisma.rentalHire.updateMany({ where: { ...crewOnly, status: "confirmed", outDate: { lte: today } }, data: { status: "out" } });
  return { out: out.count, returned: done.count };
}
