// Phone apps stage 8 (9 Dec 2026): the TWS Hub app, for everyone in the workshop. Clocking yourself in
// (staff and freelancers on a build), Who's in, scanning a label, and operator pre-use machine checks.
// My work, a piece, inductions and incidents use the Hub's own routes (/api/spaces/[slug]/…).
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { canSeeSpace, spaceBySlug, spacesFor, type SpaceTheme } from "@/lib/spaces";
import { clockOff } from "@/lib/clocking";
import { myJobIds } from "@/lib/myWork";
import { isWorkshopStaff } from "@/lib/inductions";
import { isWorkshopManager } from "@/lib/workshopCalendar";
import { current, inducted, inductionStatus } from "@/lib/inductionsCore";
import { notify } from "@/lib/clientPortal";
import { stagesFor } from "@/lib/jobStages";
import { buildStageLabel, normStage, stageIndex } from "@/lib/buildStages";
import { confirmWeek, mayConfirm } from "@/lib/twsPay";
import { readConfirmedDays } from "@/lib/twsPayCore";
import { weekLabel } from "@/lib/twsOfferCore";
import { checkLines, failedNote, fromFailedCheck, preUseState, readEvery, type Scanned } from "@/lib/twsAppCore";
import { londonToday } from "@/lib/today";

export type TwsViewer = { userId: number; name: string; email: string | null; role: string; staff: boolean; manager: boolean; space: SpaceTheme };
type Fail = { error: string; status: number };

/** The signed-in person and their workshop space: their home one, else (PSG staff) the first they can open. */
export async function twsViewer(slug?: string | null): Promise<TwsViewer | null> {
  const u = (await auth())?.user as { id?: string; role?: string; email?: string; name?: string } | undefined;
  const userId = Number(u?.id), role = u?.role ?? "";
  if (!userId || !["admin", "member", "freelancer"].includes(role)) return null;
  let space: SpaceTheme | null = null;
  if (slug) {
    space = await spaceBySlug(slug);
    if (space && (space.kind !== "workshop" || !(await canSeeSpace({ id: userId, role }, space.id)))) space = null;
  } else {
    const me = await prisma.user.findUnique({ where: { id: userId }, select: { homeEntityId: true } });
    const all = (await spacesFor({ id: userId, role })).filter(s => s.kind === "workshop");
    space = all.find(s => s.id === me?.homeEntityId) ?? all[0] ?? null;
  }
  if (!space) return null;
  const staff = await isWorkshopStaff(userId, role, space.id);
  return { userId, name: u?.name ?? "", email: u?.email?.toLowerCase() ?? null, role, staff, manager: await isWorkshopManager(userId, role, space.id), space };
}

const isStaffLogin = (v: TwsViewer) => v.role === "admin" || v.role === "member";

/** Builds this person may clock on to: every live build for staff; for freelancers, the ones they're on. */
async function clockJobs(v: TwsViewer) {
  const where: Record<string, unknown> = { entityId: v.space.id, status: "active" };
  if (!isStaffLogin(v)) {
    const mine = new Set(await myJobIds(v.userId, v.space.id));
    if (v.email) for (const b of await prisma.buildStaff.findMany({ where: { profile: { email: v.email, entityId: v.space.id, archived: false } }, select: { jobId: true } })) mine.add(b.jobId);
    where.id = { in: [...mine] };
  }
  return prisma.job.findMany({ where, select: { id: true, number: true, title: true, stage: true }, orderBy: { createdAt: "desc" } });
}

const weekStart = (now = new Date()) => { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d; };

/** Clock-in screen: am I on, the builds I can pick, who's in now, and my clocked time this week. */
export async function clockView(v: TwsViewer) {
  const [jobs, open, week] = await Promise.all([
    clockJobs(v),
    prisma.clockEntry.findMany({ where: { endAt: null, job: { entityId: v.space.id } }, select: { userId: true, jobId: true, startAt: true, user: { select: { name: true, role: true } }, job: { select: { title: true, number: true } } }, orderBy: { startAt: "asc" } }),
    prisma.clockEntry.findMany({ where: { userId: v.userId, startAt: { gte: weekStart() }, job: { entityId: v.space.id } }, select: { startAt: true, endAt: true, job: { select: { title: true } } }, orderBy: { startAt: "asc" } }),
  ]);
  const mine = open.find(o => o.userId === v.userId);
  return {
    space: { slug: v.space.slug, name: v.space.shortName ?? v.space.name },
    me: { staff: v.staff, manager: v.manager, name: v.name },
    on: mine ? { jobId: mine.jobId, build: mine.job.title, since: mine.startAt.toISOString() } : null,
    jobs: jobs.map(j => ({ id: j.id, number: j.number, title: j.title, stage: j.stage })),
    whosIn: open.map(o => ({ name: o.user.name ?? "Someone", freelancer: o.user.role === "freelancer", build: o.job.title, since: o.startAt.toISOString() })),
    week: week.map(w => ({ build: w.job.title, startAt: w.startAt.toISOString(), endAt: w.endAt?.toISOString() ?? null })),
  };
}

/** Close my open entry. Staff time becomes a day on the build (as the tablet does); a freelancer's is kept
 *  for Who's in and the lead confirming days, but not costed again: their pay is the days confirmed. */
async function closeMine(v: TwsViewer) {
  if (isStaffLogin(v)) return clockOff(v.userId);
  const open = await prisma.clockEntry.findFirst({ where: { userId: v.userId, endAt: null }, orderBy: { startAt: "desc" } });
  if (!open) return null;
  if (Date.now() - open.startAt.getTime() < 15 * 60_000) { await prisma.clockEntry.deleteMany({ where: { id: open.id, endAt: null } }); return { days: 0, jobId: open.jobId }; }
  await prisma.clockEntry.updateMany({ where: { id: open.id, endAt: null }, data: { endAt: new Date() } });
  return { days: 0, jobId: open.jobId };
}

export async function clock(v: TwsViewer, action: unknown, rawJobId: unknown): Promise<{ ok: true } | Fail> {
  if (action === "off") {
    const r = await closeMine(v);
    return r ? { ok: true } : { error: "You're not clocked in", status: 400 };
  }
  if (action !== "on") return { error: "Clock in or out", status: 400 };
  const jobId = Number(rawJobId);
  if (!(await clockJobs(v)).some(j => j.id === jobId)) return { error: "Pick one of your builds", status: 400 };
  const open = await prisma.clockEntry.findFirst({ where: { userId: v.userId, endAt: null }, select: { jobId: true } });
  if (open?.jobId === jobId) return { error: "You're already clocked in on that build", status: 409 };
  await closeMine(v); // switching builds closes the last one
  await prisma.clockEntry.create({ data: { userId: v.userId, jobId, byName: `${v.name || "Phone"} (phone)` } });
  return { ok: true };
}

/** A scanned label: the build piece with its packaging and loading, or a stored piece. */
export async function scanned(v: TwsViewer, s: Scanned) {
  if (s.slug !== v.space.slug) return { error: "That label is from another workshop", status: 404 } as Fail;
  if (s.kind === "stored") {
    const p = await prisma.storedPiece.findFirst({ where: { id: s.id, entityId: v.space.id }, select: { id: true, name: true, quantity: true, weightKg: true, outAt: true, notes: true, location: { select: { name: true } }, job: { select: { title: true } } } });
    if (!p) return { error: "That piece isn't there any more", status: 404 } as Fail;
    return { kind: "stored" as const, id: p.id, name: p.name, quantity: p.quantity, weightKg: p.weightKg, where: p.outAt ? "Gone out" : p.location?.name ?? "In store", build: p.job?.title ?? null, notes: p.notes };
  }
  const part = await prisma.buildPart.findFirst({
    where: { id: s.partId, jobId: s.jobId, job: { entityId: v.space.id } },
    select: { id: true, label: true, done: true, job: { select: { id: true, title: true, endDate: true } }, pkg: { select: { itemNumber: true, weightKg: true, loadingPosition: true, trailer: true, completedAt: true, loadedAt: true, location: { select: { name: true } }, lines: { select: { material: true, quantity: true, unit: true } } } } },
  });
  if (!part) return { error: "That piece isn't there any more", status: 404 } as Fail;
  if (!isStaffLogin(v)) {
    const mine = (await clockJobs(v)).some(j => j.id === part.job.id);
    if (!mine) return { error: "That build isn't yours", status: 403 } as Fail;
  }
  const k = part.pkg;
  return {
    kind: "part" as const, partId: part.id, jobId: part.job.id, piece: part.label, build: part.job.title, dueOut: part.job.endDate?.toISOString().slice(0, 10) ?? null,
    itemNumber: k?.itemNumber ?? null, weightKg: k?.weightKg ?? null, trailer: k?.trailer ?? null, loadingPosition: k?.loadingPosition ?? null, where: k?.location?.name ?? null,
    packed: k?.lines.map(l => [l.quantity, l.unit, l.material].filter(Boolean).join(" ")).join(", ") || null,
    state: !k?.completedAt ? "not_packaged" : k.loadedAt ? "loaded" : "packaged",
  };
}

/** Safety: my inductions (with refresher dates) and the machines with an operator check, and whether I may do it. */
export async function safetyView(v: TwsViewer) {
  const now = new Date();
  const machines = await prisma.machine.findMany({
    where: { entityId: v.space.id, archived: false, OR: [{ needsInduction: true }, { useCheckEvery: { not: null } }] },
    select: { id: true, name: true, location: true, needsInduction: true, refresherMonths: true, outOfUseAt: true, outOfUseNote: true, useChecks: true, useCheckEvery: true,
      inductions: { where: { userId: v.userId }, select: { inductedAt: true, expiresAt: true, revokedAt: true } },
      trainers: { select: { user: { select: { name: true } } } },
      useCheckRecords: { orderBy: { createdAt: "desc" }, take: 1, select: { passed: true, createdAt: true, name: true, failed: true, notes: true } } },
    orderBy: { name: "asc" },
  });
  const rows = machines.map(m => {
    const ind = current(m.inductions);
    const status = m.needsInduction ? inductionStatus(ind, now) : null;
    const last = m.useCheckRecords[0] ?? null;
    const use = preUseState(m.useCheckEvery, last, now);
    return {
      id: m.id, name: m.name, location: m.location, needsInduction: m.needsInduction, induction: status, refresherDue: ind?.expiresAt ? new Date(ind.expiresAt).toISOString().slice(0, 10) : null,
      trainers: m.trainers.map(t => t.user?.name).filter(Boolean) as string[],
      outOfUse: m.outOfUseAt ? m.outOfUseNote ?? "Out of use" : null,
      check: m.useCheckEvery ? { every: m.useCheckEvery, lines: checkLines(m.useChecks), state: use, last: last ? { passed: last.passed, at: last.createdAt.toISOString(), by: last.name, failed: checkLines(last.failed), notes: last.notes } : null } : null,
      canCheck: !!m.useCheckEvery && (v.staff || !m.needsInduction || (status ? inducted(status) : false)),
    };
  });
  return { me: { staff: v.staff, manager: v.manager }, inductions: rows.filter(r => r.needsInduction), checks: rows.filter(r => r.check) };
}

/** Record an operator's pre-use check. A fail takes the machine out of use and tells the workshop staff;
 *  a pass puts back one that a failed check took out (not one taken out by hand). */
export async function recordUseCheck(v: TwsViewer, machineId: number, body: { passed?: unknown; failed?: unknown; notes?: unknown }): Promise<{ ok: true; outOfUse: boolean } | Fail> {
  const view = await safetyView(v);
  const row = view.checks.find(c => c.id === machineId);
  if (!row) return { error: "That machine has no check to do", status: 404 };
  if (!row.canCheck) return { error: "You need to be inducted on this machine first", status: 403 };
  const lines = row.check!.lines;
  const failed = checkLines(body.failed).filter(l => lines.includes(l));
  const passed = body.passed === true && !failed.length;
  const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 1000) || null : null;
  if (!passed && !failed.length && !notes) return { error: "Say what failed", status: 400 };
  const m = await prisma.machine.findUnique({ where: { id: machineId }, select: { name: true, outOfUseAt: true, outOfUseNote: true } });
  await prisma.machineUseCheck.create({ data: { machineId, userId: v.userId, name: v.name || "Someone", passed, failed: JSON.stringify(failed), notes } });
  if (!passed) {
    await prisma.machine.update({ where: { id: machineId }, data: { outOfUseAt: new Date(), outOfUseNote: failedNote(failed, v.name || "operator") } });
    const staff = await prisma.user.findMany({ where: { homeEntityId: v.space.id, role: "member", deactivatedAt: null }, select: { id: true } });
    await notify(staff.map(s => s.id).filter(id => id !== v.userId), { title: `${m?.name ?? "A machine"} failed its pre-use check: out of use`, body: [failed.join("; "), notes].filter(Boolean).join(" · ") || null, link: `/spaces/${v.space.slug}/safety#equipment`, kind: "equipment_failed" });
    return { ok: true, outOfUse: true };
  }
  if (m?.outOfUseAt && fromFailedCheck(m.outOfUseNote)) await prisma.machine.update({ where: { id: machineId }, data: { outOfUseAt: null, outOfUseNote: null } });
  return { ok: true, outOfUse: !!m?.outOfUseAt && !fromFailedCheck(m.outOfUseNote) };
}

/** Workshop staff set a machine's operator check: its lines and how often (none to switch it off). */
export async function setUseCheck(v: TwsViewer, machineId: number, body: { lines?: unknown; every?: unknown }): Promise<{ ok: true } | Fail> {
  if (!v.staff) return { error: "Workshop staff only", status: 403 };
  const m = await prisma.machine.findFirst({ where: { id: machineId, entityId: v.space.id, archived: false }, select: { id: true } });
  if (!m) return { error: "That machine isn't there", status: 404 };
  const every = readEvery(body.every), lines = checkLines(body.lines);
  if (every && !lines.length) return { error: "Add at least one thing to check", status: 400 };
  await prisma.machine.update({ where: { id: machineId }, data: { useCheckEvery: every, useChecks: JSON.stringify(lines) } });
  return { ok: true };
}

/** Machines in this workshop, for staff setting up checks. */
export async function machinesForSetup(v: TwsViewer) {
  if (!v.staff) return [];
  const ms = await prisma.machine.findMany({ where: { entityId: v.space.id, archived: false }, select: { id: true, name: true, useChecks: true, useCheckEvery: true }, orderBy: { name: "asc" } });
  return ms.map(m => ({ id: m.id, name: m.name, every: m.useCheckEvery, lines: checkLines(m.useChecks) }));
}

/** Builds: live ones (with where they are), quotes, and ones delivered in the last 60 days. Staff see every
 *  build in the workshop; freelancers, the ones they're on. */
export async function buildsList(v: TwsViewer) {
  const since = new Date(Date.now() - 60 * 86_400_000);
  const mine = isStaffLogin(v) ? null : (await clockJobs(v)).map(j => j.id);
  const jobs = await prisma.job.findMany({
    where: { entityId: v.space.id, ...(mine ? { id: { in: mine } } : {}), OR: [{ status: "active" }, { status: "complete", updatedAt: { gte: since } }] },
    select: { id: true, number: true, title: true, status: true, stage: true, endDate: true, forProduction: { select: { name: true } },
      stageRows: { select: { stage: true, status: true } },
      parts: { select: { done: true, issues: { where: { status: "open" }, select: { id: true } } } } },
    orderBy: [{ endDate: "asc" }, { createdAt: "desc" }],
  });
  const rows = jobs.map(j => {
    const stage = normStage(j.stage);
    // Builds whose stage rows aren't made yet count the stages before the current one
    const done = j.stageRows.length ? j.stageRows.filter(r => r.status === "done").length : Math.max(0, stageIndex(j.stage));
    return {
      id: j.id, number: j.number, title: j.title, show: j.forProduction?.name ?? null, dueOut: j.endDate?.toISOString().slice(0, 10) ?? null,
      stage, stageLabel: buildStageLabel(j.stage), stagesDone: done,
      pieces: j.parts.length, piecesDone: j.parts.filter(p => p.done).length, openIssues: j.parts.reduce((t, p) => t + p.issues.length, 0),
      group: j.status === "complete" || stage === "finished" && done >= 10 ? "delivered" : !stage || stage === "quote" ? "quotes" : "live",
    };
  });
  return { me: { staff: v.staff, manager: v.manager }, live: rows.filter(r => r.group === "live"), quotes: rows.filter(r => r.group === "quotes"), delivered: rows.filter(r => r.group === "delivered") };
}

/** One build: its 11 stages, who's on it by department, and who's clocked in on it now. */
export async function buildView(v: TwsViewer, jobId: number) {
  const list = await buildsList(v);
  const row = [...list.live, ...list.quotes, ...list.delivered].find(b => b.id === jobId);
  if (!row) return null;
  const [stages, staff, open] = await Promise.all([
    stagesFor(jobId),
    prisma.buildStaff.findMany({ where: { jobId }, select: { id: true, department: true, head: true, status: true, startDate: true, endDate: true, profile: { select: { name: true } } }, orderBy: [{ department: "asc" }, { head: "desc" }] }),
    prisma.clockEntry.findMany({ where: { jobId, endAt: null }, select: { startAt: true, user: { select: { name: true } } } }),
  ]);
  return {
    ...row, me: list.me, stagesDone: stages.filter(x => x.status === "done").length,
    stages: stages.map(s => ({ stage: s.stage, label: s.label, status: s.status, canStart: s.canStart, why: s.why, completeWhy: s.completeWhy, completedAt: s.completedAt, completedBy: s.completedBy })),
    staffing: staff.map(s => ({ id: s.id, name: s.profile.name, department: s.department, head: s.head, status: s.status, from: s.startDate?.toISOString().slice(0, 10) ?? null, to: s.endDate?.toISOString().slice(0, 10) ?? null })),
    whosIn: open.map(o => ({ name: o.user.name ?? "Someone", since: o.startAt.toISOString() })),
  };
}

/** Days to confirm: accepted weeks that have started and aren't invoiced, from the last 6 weeks. A workshop
 *  manager sees everyone; a build lead (staff or freelancer), their own department on their builds. */
export async function confirmList(v: TwsViewer) {
  const today = londonToday();
  const since = new Date(Date.now() - 42 * 86_400_000);
  let scope: { jobId: number; department: string }[] | null = null;
  if (!v.manager) {
    scope = v.email ? await prisma.buildStaff.findMany({ where: { head: true, profile: { email: v.email, entityId: v.space.id }, job: { status: "active" } }, select: { jobId: true, department: true } }) : [];
    if (!scope.length) return { me: { manager: false, lead: false }, weeks: [] };
  }
  const weeks = await prisma.buildStaffWeek.findMany({
    where: { status: "accepted", invoiceId: null, monday: { gte: since, lte: new Date(`${today}T00:00:00Z`) },
      // A lead doesn't confirm their own days: a workshop manager does
      booking: { job: { entityId: v.space.id, status: "active" }, ...(scope ? { AND: [{ OR: scope.map(x => ({ jobId: x.jobId, department: x.department })) }, { OR: [{ profile: { email: null } }, { profile: { email: { not: v.email } } }] }] } : {}) } },
    select: { monday: true, days: true, workedDays: true, confirmedAt: true, confirmedBy: { select: { name: true } },
      booking: { select: { id: true, department: true, profile: { select: { name: true } }, job: { select: { id: true, title: true } } } } },
    orderBy: [{ monday: "desc" }],
  });
  return {
    me: { manager: v.manager, lead: !!scope?.length },
    weeks: weeks.map(w => {
      const monday = w.monday.toISOString().slice(0, 10);
      return { bookingId: w.booking.id, monday, week: weekLabel(monday), name: w.booking.profile.name, department: w.booking.department, jobId: w.booking.job.id, build: w.booking.job.title, booked: w.days, worked: w.workedDays, confirmedBy: w.confirmedAt ? w.confirmedBy?.name ?? "someone" : null };
    }),
  };
}

export async function confirmDays(v: TwsViewer, body: { bookingId?: unknown; monday?: unknown; days?: unknown }): Promise<{ ok: true } | Fail> {
  const bookingId = Number(body.bookingId);
  const b = Number.isInteger(bookingId) ? await prisma.buildStaff.findFirst({ where: { id: bookingId, job: { entityId: v.space.id } }, select: { id: true, profile: { select: { email: true } } } }) : null;
  if (!b) return { error: "Not found", status: 404 };
  if (!v.manager && v.email && b.profile.email?.toLowerCase() === v.email) return { error: "A workshop manager confirms your own days", status: 403 };
  if (!(await mayConfirm({ userId: v.userId, role: v.role }, b.id))) return { error: "Only the build lead or a workshop manager confirms days", status: 403 };
  const monday = typeof body.monday === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.monday) ? body.monday : null;
  const days = readConfirmedDays(body.days);
  if (!monday || days === null) return { error: "Say which week and how many days (0 to 7)", status: 400 };
  const r = await confirmWeek(b.id, monday, days, v.userId);
  return "error" in r ? { error: r.error!, status: r.status! } : { ok: true };
}
