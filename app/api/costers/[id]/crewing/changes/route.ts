// Crew booking part 4 (5 Dec 2026): a coster changed after people were moved across, and it's been
// signed off again. POST { rowIds } sends the changes for those rows:
// - new days: the crew job (or crew list place) takes the new run; everyone asked and still in the
//   running is told the new days and pay; anyone booked keeps their place, on the new days
// - someone else on the row, or the row taken off: the crew job goes (anyone booked or still in the
//   running is told they're no longer needed), or their place on the crew list goes; the row can
//   then be moved across again
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { costerFor, parseContent } from "@/lib/staffingCosterServer";
import { crewingState } from "@/lib/costerCrewingServer";
import { runSpan } from "@/lib/crewRun";
import { JOB_INCLUDE, tellCrew } from "@/lib/crewOffers";

const at = (iso: string) => new Date(`${iso}T00:00:00Z`);

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await costerFor((await params).id);
  if ("error" in r) return r.error;
  const c = r.coster;
  if (c.status !== "signed_off") return NextResponse.json({ error: "Send the changes once the coster is signed off again" }, { status: 409 });
  const b = await req.json().catch(() => ({}));
  const want = Array.isArray(b.rowIds) ? new Set((b.rowIds as unknown[]).map(String)) : null;
  if (!want?.size) return NextResponse.json({ error: "Pick the changes to send" }, { status: 400 });
  const content = parseContent(c.content);
  const st = await crewingState(c.id, c.productionId, content);
  const todo = [...st.rows.filter(x => x.change).map(x => ({ rowId: x.rowId, change: x.change!, moved: x.moved!, run: x.run })), ...st.gone.map(g => ({ rowId: g.rowId, change: g.change, moved: g.moved, run: g.run }))].filter(x => want.has(x.rowId));
  if (todo.length !== want.size) return NextResponse.json({ error: "Something picked hasn't changed, or was already sent. Reload and try again." }, { status: 409 });

  let told = 0;
  const done: { rowId: string; change: string }[] = [];
  for (const t of todo) {
    if (t.change === "days") {
      const span = runSpan(t.run), runDays = JSON.stringify(t.run);
      const dates = { startDate: span ? at(span.first) : null, endDate: span ? at(span.last) : null };
      if (t.moved.kind === "job") {
        await prisma.crewJob.update({ where: { id: t.moved.jobId }, data: { runDays, ...(span ? { date: at(span.first) } : {}) } });
        const job = (await prisma.crewJob.findUnique({ where: { id: t.moved.jobId }, include: JOB_INCLUDE }))!;
        const pcs = job.offers.filter(o => o.status === "booked" && o.productionCrewId).map(o => o.productionCrewId!);
        if (pcs.length) await prisma.productionCrew.updateMany({ where: { id: { in: pcs } }, data: { runDays, ...dates } });
        for (const o of job.offers.filter(o => ["offered", "available", "booked"].includes(o.status))) {
          await tellCrew("changed", o, job).catch(() => null);
          told++;
        }
      } else {
        await prisma.productionCrew.update({ where: { id: t.moved.pcId }, data: { runDays, ...dates } });
      }
    } else if (t.moved.kind === "job") {
      // Someone else on the row, or it's off the coster: the job goes, as removing it from crewing does
      const job = (await prisma.crewJob.findUnique({ where: { id: t.moved.jobId }, include: JOB_INCLUDE }))!;
      const pcs = job.offers.filter(o => o.status === "booked" && o.productionCrewId).map(o => o.productionCrewId!);
      if (pcs.length) await prisma.productionCrew.deleteMany({ where: { id: { in: pcs } } });
      await prisma.financeFlag.deleteMany({ where: { crewOfferId: { in: job.offers.map(o => o.id) }, status: "open" } });
      await prisma.crewJob.delete({ where: { id: job.id } });
      for (const o of job.offers.filter(o => ["offered", "available", "booked"].includes(o.status))) {
        await tellCrew("released", o, job).catch(() => null);
        told++;
      }
    } else {
      await prisma.productionCrew.delete({ where: { id: t.moved.pcId } }).catch(() => null);
    }
    done.push({ rowId: t.rowId, change: t.change });
  }
  return NextResponse.json({ done, told, ...(await crewingState(c.id, c.productionId, content)) });
}
