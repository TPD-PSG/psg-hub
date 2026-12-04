// A booked crew member's run of days as a calendar file (.ics), from their private link (no login).
// Only once they're booked, and only for a run of days from a staffing coster.
import { prisma } from "@/lib/prisma";
import { parseRun, runIcs } from "@/lib/crewRun";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const o = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? await prisma.crewOffer.findUnique({ where: { token }, select: { id: true, status: true, job: { select: { role: true, runDays: true, callTime: true, location: true, production: { select: { name: true } }, hire: { select: { title: true } } } } } }) : null;
  const run = o ? parseRun(o.job.runDays) : null;
  if (!o || o.status !== "booked" || !run?.some(d => d.date)) return new Response("Not found", { status: 404 });
  const what = o.job.production?.name ?? o.job.hire?.title ?? "PSG";
  const body = runIcs({ uid: `psg-crew-offer-${o.id}`, role: o.job.role, what, run, callTime: o.job.callTime, location: o.job.location });
  const file = `${what.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "crew"}-days.ics`;
  return new Response(body, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="${file}"`, "Cache-Control": "no-store" } });
}
