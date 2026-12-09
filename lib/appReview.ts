// Phone apps stage 9 (9 Dec 2026): the sign-in Apple's and Google's reviewers use. Two sample logins,
// one per app, that sign in with a fixed code (APP_REVIEW_CODE in Railway › Variables) instead of an
// emailed one, and only ever see sample data made here: a sample crew job for the PSG Hub login, and a
// sample workshop with one build for the TWS Hub login. With APP_REVIEW_CODE unset they can't sign in.
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { REVIEW_EMAILS, isReviewEmail, readReviewCode, reviewCodeOk } from "@/lib/appReviewCore";

export { REVIEW_EMAILS, isReviewEmail };
const NAMES = { psg: "Sam Sample (app review)", tws: "Tara Sample (app review)" };
const WORKSHOP_SLUG = "app-review-workshop";
const JOB_PREFIX = "Sample (app review)";

export const reviewCode = () => readReviewCode(process.env.APP_REVIEW_CODE);
export const reviewCodeMatches = (email: string, code: string) => reviewCodeOk(email, code, reviewCode());

const day = (n: number) => { const d = new Date(); d.setUTCHours(12, 0, 0, 0); d.setUTCDate(d.getUTCDate() + n); return d; };
const iso = (d: Date) => d.toISOString().slice(0, 10);
const tok = () => crypto.randomBytes(16).toString("hex");
// A blank signature (a 1×1 white PNG) for the sample induction
const BLANK = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

export type ReviewStatus = { codeSet: boolean; emails: typeof REVIEW_EMAILS; made: boolean; madeAt: string | null };

export async function reviewStatus(): Promise<ReviewStatus> {
  const u = await prisma.user.findFirst({ where: { email: REVIEW_EMAILS.psg }, select: { createdAt: true } });
  return { codeSet: !!reviewCode(), emails: REVIEW_EMAILS, made: !!u, madeAt: u?.createdAt.toISOString() ?? null };
}

/** Take the sample logins and everything made for them away. Safe to run when there's nothing. */
export async function removeReviewData() {
  const users = await prisma.user.findMany({ where: { email: { in: Object.values(REVIEW_EMAILS) } }, select: { id: true } });
  const ids = users.map(u => u.id);
  const ws = await prisma.entity.findUnique({ where: { slug: WORKSHOP_SLUG }, select: { id: true } });
  if (ws) {
    await prisma.job.deleteMany({ where: { entityId: ws.id } });
    await prisma.machine.deleteMany({ where: { entityId: ws.id } });
    await prisma.staffProfile.deleteMany({ where: { entityId: ws.id } });
  }
  await prisma.crewPlan.deleteMany({ where: { name: { startsWith: JOB_PREFIX } } });
  await prisma.crew.deleteMany({ where: { OR: [{ email: { in: Object.values(REVIEW_EMAILS) } }, { name: { endsWith: "(app review)" } }] } });
  if (ids.length) {
    await prisma.clockEntry.deleteMany({ where: { userId: { in: ids } } });
    await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
    await prisma.appDevice.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  }
  await prisma.appSignInCode.deleteMany({ where: { email: { in: Object.values(REVIEW_EMAILS) } } });
  if (ws) await prisma.entity.delete({ where: { id: ws.id } });
}

/** Make (or remake, with fresh dates) the two sample logins and their sample data. */
export async function makeReviewData() {
  await removeReviewData();

  // PSG Hub: a crew member booked on a sample crew job over the next three weeks, with a hotel
  const psg = await prisma.user.create({ data: { email: REVIEW_EMAILS.psg, name: NAMES.psg, role: "crew", passwordHash: `!${tok()}`, permissions: JSON.stringify({ modules: [], allProductions: false, entityIds: [] }) } });
  const sam = await prisma.crew.create({ data: { name: NAMES.psg, email: REVIEW_EMAILS.psg, discipline: "LX", worksFor: "psg", workerType: "crew", userId: psg.id } });
  const alex = await prisma.crew.create({ data: { name: "Alex Sample (app review)", discipline: "LX", worksFor: "psg", workerType: "crew" } });
  const cell = (call: string, end: string) => ({ count: 2, call, end, split: null, notes: null, kit: null });
  const days = [
    { id: "d1", date: iso(day(2)), label: "Get-in" }, { id: "d2", date: iso(day(3)), label: "Focus" },
    { id: "d3", date: iso(day(16)), label: "Get-out" }, { id: "d4", date: iso(day(20)), label: "Get-in (next venue)" },
  ];
  const content = { days, roles: [{ id: "lx", role: "LX crew", type: "crew", kit: "Gloves, torch and steel toe-caps" }], cells: Object.fromEntries(days.map(d => [`lx:${d.id}`, cell("08:00", "18:00")])) };
  const plan = await prisma.crewPlan.create({ data: { name: `${JOB_PREFIX}: The Sample Musical, UK tour`, status: "confirmed", content: JSON.stringify(content) } });
  const mine = await prisma.crewPlanPick.create({ data: { planId: plan.id, roleId: "lx", crewId: sam.id, dayIds: JSON.stringify(["d1", "d2", "d3"]), status: "confirmed", toldAt: new Date(), token: tok() } });
  await prisma.crewPlanPick.create({ data: { planId: plan.id, roleId: "lx", crewId: alex.id, dayIds: JSON.stringify(["d1", "d2", "d3"]), status: "confirmed", toldAt: new Date(), token: tok() } });
  await prisma.crewAvailAsk.create({ data: { planId: plan.id, roleId: "lx", crewId: sam.id, dayIds: JSON.stringify(["d4"]), token: tok() } });
  const acc = await prisma.crewAccommodation.create({ data: { planId: plan.id, hotelName: "Sample Hotel", breakfast: true, vanParking: true, notes: "A sample booking for the app review.", paidBy: "client" } });
  await prisma.crewStay.create({ data: { accommodationId: acc.id, pickId: mine.id, checkIn: day(2), checkOut: day(4), bookingRef: "SAMPLE1", ratePerNight: 0 } });

  // TWS Hub: a freelancer in a sample workshop, on one sample build, with pieces and a machine check
  const ws = await prisma.entity.create({ data: { name: "Sample workshop (app review)", shortName: "SAMPLE", slug: WORKSHOP_SLUG, hasSpace: true, spaceKind: "workshop" } });
  const tws = await prisma.user.create({ data: { email: REVIEW_EMAILS.tws, name: NAMES.tws, role: "freelancer", passwordHash: `!${tok()}`, homeEntityId: ws.id } });
  await prisma.crew.create({ data: { name: NAMES.tws, email: REVIEW_EMAILS.tws, discipline: "Carpentry", worksFor: "tws", workerType: "freelancer", userId: tws.id } });
  const me = await prisma.staffProfile.create({ data: { entityId: ws.id, name: NAMES.tws, email: REVIEW_EMAILS.tws } });
  const other = await prisma.staffProfile.create({ data: { entityId: ws.id, name: "Jo Sample" } });
  const job = await prisma.job.create({ data: { number: "SAMPLE-001", title: "Sample: Jack and the Beanstalk set", entityId: ws.id, jobType: "workshop", stage: "build", status: "active", endDate: day(24) } });
  for (const [i, label] of ["Beanstalk trunk (lower)", "Cottage flat with door", "Giant's table top"].entries()) {
    await prisma.buildPart.create({ data: { jobId: job.id, label, userId: tws.id, startDate: day(i * 2), days: 2 } });
  }
  const mon = new Date(); mon.setUTCHours(0, 0, 0, 0); mon.setUTCDate(mon.getUTCDate() - ((mon.getUTCDay() + 6) % 7));
  for (const [profileId, head] of [[me.id, true], [other.id, false]] as const) {
    await prisma.buildStaff.create({ data: { jobId: job.id, profileId, department: "carpentry", head, status: "booked", startDate: mon, endDate: new Date(mon.getTime() + 18 * 86_400_000), weeks: { create: [0, 1, 2].map(w => ({ monday: new Date(mon.getTime() + w * 7 * 86_400_000), days: 5, status: "accepted" })) } } });
  }
  const saw = await prisma.machine.create({ data: { entityId: ws.id, name: "Panel saw (sample)", category: "machine", needsInduction: true, useChecks: JSON.stringify(["Blade guard in place", "Dust extraction on", "Emergency stop works"]), useCheckEvery: "day" } });
  await prisma.machineInduction.create({ data: { machineId: saw.id, userId: tws.id, personName: NAMES.tws, trainerName: "Sample trainer", inductedAt: day(-30), expiresAt: day(335), traineeSignature: BLANK, trainerSignature: BLANK } });
  return reviewStatus();
}
