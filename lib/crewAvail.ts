// Availability checks from a crew booking (8 Dec 2026, Toby). From Pick people, tick several people who
// do a role and ask if they're free on its days: each gets an email with a private link (and a
// notification on their Hub login, so it shows in the crew app) where they tick the days they can do.
// Their answer shows in the picker; the PM is told. Asking again resets their answer. No rates shown.
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { sendEmail, mailConfigured } from "@/lib/mail";
import { notify } from "@/lib/clientPortal";
import { readPlan, type PlanContent } from "@/lib/crewPlanCore";
import { datesOf, roleDays } from "@/lib/crewPickCore";
import { pickLines } from "@/lib/crewPicks";
import { answerWords, readDayIds, readFree, type AvailView } from "@/lib/crewAvailCore";

const ORIGIN = () => process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group";
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const dayWords = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

type Plan = { id: number; name: string; content: string; status: string; venue: { name: string; city: string | null } | null; venueText: string | null };

/** Ask people if they're free for a role. Returns who was asked and how each was reached. */
export async function askAvailability(plan: Plan, roleId: string, crewIds: number[], note: string | null, byId: number | null) {
  const content = readPlan(plan.content);
  const role = content.roles.find(r => r.id === roleId);
  if (!role) return { error: "That role isn't on the plan" };
  const dayIds = roleDays(content, roleId);
  if (!dayIds.length) return { error: "That role has no days on the plan yet" };
  const people = await prisma.crew.findMany({ where: { id: { in: crewIds } }, select: { id: true, name: true, email: true, userId: true } });
  if (!people.length) return { error: "Tick who to ask" };
  const dates = datesOf(content, dayIds).sort();
  const when = dates.length === 1 ? dayWords(dates[0]) : dates.length ? `${dayWords(dates[0])} to ${dayWords(dates[dates.length - 1])}` : "";
  const subject = `Are you free? ${role.role}, ${plan.name}${when ? `, ${when}` : ""}`;
  const where = plan.venue ? `${plan.venue.name}${plan.venue.city ? `, ${plan.venue.city}` : ""}` : plan.venueText;
  const asked: { crewId: number; name: string; channel: string }[] = [];
  for (const c of people) {
    const was = await prisma.crewAvailAsk.findUnique({ where: { planId_roleId_crewId: { planId: plan.id, roleId, crewId: c.id } }, select: { token: true } });
    const token = was?.token ?? crypto.randomBytes(24).toString("base64url");
    await prisma.crewAvailAsk.upsert({
      where: { planId_roleId_crewId: { planId: plan.id, roleId, crewId: c.id } },
      create: { planId: plan.id, roleId, crewId: c.id, dayIds: JSON.stringify(dayIds), token, sentById: byId },
      update: { dayIds: JSON.stringify(dayIds), freeDayIds: null, answeredAt: null, note: null, sentAt: new Date(), sentById: byId },
    });
    const link = `${ORIGIN()}/crew-availability/${token}`;
    let emailed = false;
    if (c.email && mailConfigured()) {
      const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:560px">
        <p>Hi ${esc(c.name.split(/\s+/)[0])},</p><p>Are you free for this? Tap the button and tick the days you can do. Nothing's booked yet.</p>
        <table style="border-collapse:collapse;margin:12px 0">${([["Job", role.role], ["For", plan.name], where ? ["Where", where] : null] as ([string, string] | null)[]).filter(Boolean).map(r => `<tr><td style="padding:4px 12px 4px 0;color:#5f626a">${esc(r![0])}</td><td style="padding:4px 0;font-weight:bold">${esc(r![1])}</td></tr>`).join("")}</table>
        <ul style="margin:0 0 12px;padding-left:18px">${pickLines(content, roleId, dayIds).map(l => `<li>${esc(l)}</li>`).join("")}</ul>
        ${note ? `<p style="white-space:pre-wrap">${esc(note)}</p>` : ""}
        <p><a href="${link}" style="display:inline-block;background:#1a1d21;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">Tick the days you're free</a></p>
        <p style="color:#5f626a;font-size:12px">Production Solutions Group. This link is just for you.</p></div>`;
      try { await sendEmail({ to: c.email, subject, html }); emailed = true; } catch (e) { console.error("[crew availability] email", e instanceof Error ? e.message : e); }
    }
    if (c.userId) await notify([c.userId], { title: subject, body: "Tick the days you can do", link: `/crew-availability/${token}`, kind: "crew_booking" }).catch(() => null);
    const channel = emailed && c.userId ? "email+hub" : emailed ? "email" : c.userId ? "hub" : "none";
    await prisma.crewPlanMessage.create({ data: { planId: plan.id, kind: "availability", channel, toText: emailed ? `${c.name} <${c.email}>` : c.name, subject, byId } });
    asked.push({ crewId: c.id, name: c.name, channel });
  }
  return { asked };
}

/** What everyone asked for a role said, by crew id (for the picker). */
export async function availFor(planId: number, roleId: string, content: PlanContent): Promise<Map<number, AvailView>> {
  const rows = await prisma.crewAvailAsk.findMany({ where: { planId, roleId }, select: { crewId: true, dayIds: true, freeDayIds: true, answeredAt: true, note: true, sentAt: true } });
  const date = (ids: string[]) => datesOf(content, ids).sort();
  return new Map(rows.map(r => {
    const free = readFree(r.freeDayIds);
    return [r.crewId, { asked: date(readDayIds(r.dayIds)), free: free == null ? null : date(free), answeredAt: r.answeredAt?.toISOString() ?? null, note: r.note, sentAt: r.sentAt.toISOString() }];
  }));
}

/** Tell the PM someone answered. */
export async function tellPmAvail(plan: { id: number; name: string; pmId: number | null; createdById: number | null; content: string }, a: { roleId: string; dayIds: string; freeDayIds: string | null; note: string | null }, name: string) {
  const content = readPlan(plan.content);
  const role = content.roles.find(r => r.id === a.roleId)?.role ?? "Crew";
  const words = answerWords(content, readDayIds(a.dayIds), readFree(a.freeDayIds), dayWords);
  const subject = `${name}: ${words.charAt(0).toLowerCase()}${words.slice(1)} for ${role} on ${plan.name}`;
  const to = plan.pmId ?? plan.createdById;
  if (to) await notify([to], { kind: "crew_booking_answered", title: subject, body: a.note, link: `/crew/bookings/${plan.id}#people` }).catch(() => null);
  await prisma.crewPlanMessage.create({ data: { planId: plan.id, kind: "availability_answer", channel: to ? "hub" : "none", toText: `From ${name}`, subject } });
}
