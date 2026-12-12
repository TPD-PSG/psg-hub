// Planned visits to the workshop for a build (12 Dec 2026): a designer, client or anyone else coming in on a day.
// Stage Door (PSG's reception sign-in app) shows today's as "Visiting today" and tells the build's PM.
import { prisma } from "@/lib/prisma";

export const VISIT_SELECT = { id: true, date: true, contactId: true, name: true, company: true, role: true, notes: true } as const;

/** This build's visits from today on (London's date), soonest first. */
export function upcomingVisits(jobId: number, today: Date) {
  return prisma.jobVisit.findMany({ where: { jobId, date: { gte: today } }, orderBy: [{ date: "asc" }, { name: "asc" }], select: VISIT_SELECT });
}

/** A visit from the form: a day (YYYY-MM-DD, today or later) and either one of the build's contacts or a name. */
export async function visitFields(jobId: number, body: Record<string, unknown>, today: Date): Promise<{ data: { date: Date; contactId: number | null; name: string; company: string | null; role: string | null; notes: string | null } } | { error: string }> {
  const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  const day = typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? new Date(`${body.date}T00:00:00.000Z`) : null;
  if (!day || Number.isNaN(day.getTime())) return { error: "Pick the day they're coming" };
  if (day < today) return { error: "That day has passed" };
  if (day.getTime() > today.getTime() + 400 * 86_400_000) return { error: "Pick a day in the next year" };
  const notes = text(body.notes, 300);
  const contactId = typeof body.contactId === "number" ? body.contactId : typeof body.contactId === "string" && /^\d+$/.test(body.contactId) ? Number(body.contactId) : null;
  if (contactId) {
    const c = await prisma.jobContact.findFirst({ where: { id: contactId, jobId }, select: { id: true, name: true, company: true, role: true } });
    if (!c) return { error: "That person isn't on this build" };
    return { data: { date: day, contactId: c.id, name: c.name, company: c.company, role: c.role, notes } };
  }
  const name = text(body.name, 120);
  if (!name) return { error: "Who's coming?" };
  return { data: { date: day, contactId: null, name, company: text(body.company, 120), role: text(body.role, 40), notes } };
}
