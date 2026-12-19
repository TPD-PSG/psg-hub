import { NextRequest, NextResponse } from "next/server";
import { sameSecret } from "@/lib/sameSecret";
import { prisma } from "@/lib/prisma";
import { recordRun } from "@/lib/job-status";
import { summariseDaily } from "@/lib/jobSummaries";
import { weekDigest } from "@/lib/showDigest";
import { digestLine, mondayOf } from "@/lib/showDigestCore";
import { overdueSummary } from "@/lib/overdueSummaryCore";
import { allLeads, hsLeadIds, incidentPath, localStaff } from "@/lib/incidents";
import { checkState, KIND_LABEL as CHECK_LABEL } from "@/lib/equipmentCore";
import { REMIND_DAYS } from "@/lib/complianceCore";
import { canEditSuppliers } from "@/lib/permissions";
import { crewReminders, type Expiring } from "@/lib/crewRemindCore";
import { checkStatus as hsCheckStatus } from "@/lib/hsChecksCore";
import { QUAL_KINDS, isQualKind } from "@/lib/crewCore";
import { ir35ReviewDue } from "@/lib/crewPayCardCore";
import { canAccess, parsePerms } from "@/lib/permissions";
import { ukDay, daysUntilUk } from "@/lib/dateRules";
import { incidentRef } from "@/lib/incidentsCore";
import { deliver } from "@/lib/notifyPrefs";
import { startFeeds } from "@/lib/tenderFeeds";
import { deleteOldPolls, loadPoll, remindNonVoters } from "@/lib/meetingPolls";
import { dueAutoReminder } from "@/lib/meetingPollsCore";
import { sendWeekly } from "@/lib/whatsNew";
import { sendProjectionAlerts } from "@/lib/projectionsAlerts";
import { draftReviews } from "@/lib/projectionsReview";
import { mondayOfUk } from "@/lib/whatsNewCore";
import { announceBatch, buildBatch } from "@/lib/marketingBot";
import { nextWeekStart, ukWeekday } from "@/lib/marketingBotCore";
import { markExpiredChannels } from "@/lib/marketingPosting";
import { pullRecentMetrics } from "@/lib/marketingMetrics";
import { pullPostStats } from "@/lib/marketingPostStats";
import { runReports } from "@/lib/marketingReports";
import { runSeo } from "@/lib/marketingSeo";
import { runShops } from "@/lib/marketingShop";
import { findRequests } from "@/lib/marketingReviewRequests";
import { runCompetitors, thisWeek } from "@/lib/marketingCompetitors";
import { runAwardReminders } from "@/lib/marketingAwards";
import { checkSwitchOver } from "@/lib/marketingSwitch";
import { thursdayOffers } from "@/lib/rentalOffers";
import { remindHolds } from "@/lib/eventEnquiries";
import { thursdayEmails } from "@/lib/rentalEmail";
import { dailyDraft, dailyLate } from "@/lib/intercompanyMonths";
import { settledWeek } from "@/lib/marketingSeoCore";
import type { NotifyKind } from "@/lib/notifyKinds";

// Which kind of notification each daily reminder is (by its key), so it follows each person's
// notification settings. Others (RIDDOR, kit checks, compliance, refreshers, tenders) show in the Hub.
const DAILY_KINDS: [string, NotifyKind][] = [["task-", "task_due"], ["signoff-", "signoff_needed"], ["kd-", "key_date"], ["todo-", "invoice_due"], ["meeting-actions-", "meeting_actions"], ["closed-", "show_closed"], ["incident-action-", "incident_action"], ["digest-", "weekly_digest"], ["crew-expiry-", "crew_expiry"], ["hs-ticket-", "hs_ticket"], ["hs-check-", "hs_check"], ["supplier-ins-", "supplier_insurance"]];

export const dynamic = "force-dynamic";

// Called by Railway cron daily — creates in-app notifications for upcoming/overdue items.
// Protected by a shared secret set in NOTIFY_SECRET env var.
async function runDaily(req: NextRequest): Promise<Response> {
  const secret = process.env.NOTIFY_SECRET;
  if (!sameSecret(req.headers.get("x-notify-secret"), secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const in3Days = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

  const created: string[] = [];

  // Load today's notifications once, so re-running the job never sends duplicates
  // (this used to check the database separately for every task, date and person)
  const today = await prisma.notification.findMany({
    where: { createdAt: { gte: startOfToday } },
    select: { userId: true, link: true, title: true },
  });
  const sentLinks = new Set(today.map(n => `${n.userId}|${n.link}`));
  const sentTitles = new Set(today.map(n => `${n.userId}|${n.title}`));
  const queue: { userId: number; title: string; body?: string; link: string; kind: NotifyKind | null }[] = [];
  const add = (n: { userId: number; title: string; body?: string; link: string }, key: string) => {
    queue.push({ ...n, kind: DAILY_KINDS.find(([p]) => key.startsWith(p))?.[1] ?? null });
    sentLinks.add(`${n.userId}|${n.link}`);
    sentTitles.add(`${n.userId}|${n.title}`);
    created.push(key);
  };

  // Each section runs on its own: one failing never stops the rest, the save or the backup
  // (audit round 2). Failures are named in the run's result and its status.
  const failed: string[] = [];
  const section = async (name: string, fn: () => Promise<void>) => {
    try { await fn(); } catch (e) { failed.push(name); console.error(`[notify-daily] section ${name} failed:`, e instanceof Error ? e.message : e); }
  };
  // Shared by several sections
  const todayUk = ukDay(now);
  const daysUntil = (d: Date) => daysUntilUk(d, now); // UK calendar days, the shared rule (lib/dateRules)
  const admins = await prisma.user.findMany({ where: { role: "admin" }, select: { id: true } });
  const isMondayUk = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "Europe/London" }).format(now) === "Monday";
  // Stage reminders (audit round 2): rather than firing only on an exact day (so a missed run lost
  // it), each reminder goes once when its stage is reached: the stage is in the link (…&r=30), and
  // links already sent in the past year aren't sent again. Every count is in UK calendar days.
  const past = await prisma.notification.findMany({
    where: { createdAt: { gte: new Date(now.getTime() - 400 * 86400e3) }, link: { contains: "r=" } },
    select: { userId: true, link: true },
  });
  const sentEver = new Set(past.map(n => `${n.userId}|${n.link}`));
  /** The stage due now: the smallest threshold at or above the days left (null once it's past). */
  const stageFor = (left: number, stages: number[]) => (left < 0 ? null : [...stages].sort((x, y) => x - y).find(t => left <= t) ?? null);
  const sendOnce = (n: { userId: number; title: string; body?: string; link: string }, key: string) => {
    if (sentEver.has(`${n.userId}|${n.link}`) || sentLinks.has(`${n.userId}|${n.link}`)) return;
    sentEver.add(`${n.userId}|${n.link}`);
    add(n, key);
  };
  const inDays = (left: number) => (left === 0 ? "today" : left === 1 ? "tomorrow" : `in ${left} days`);

  // ── 1. Tasks due today, and overdue ones (not done) ───────────────────────
  // Due today: one notice each. Overdue (14 Dec 2026): one morning summary per person listing them
  // all, rather than a notice for every late task every day (see lib/overdueSummaryCore).
  await section("tasks due", async () => {
    const overdueTasks = await prisma.task.findMany({
      where: { status: { not: "done" }, dueDate: { lt: endOfToday }, assigneeUserId: { not: null } },
      select: { id: true, title: true, dueDate: true, assigneeUserId: true, production: { select: { name: true } } },
      orderBy: { dueDate: "asc" },
    });
    const late = new Map<number, typeof overdueTasks>();
    for (const task of overdueTasks) {
      if (!task.assigneeUserId) continue;
      if (task.dueDate && new Date(task.dueDate) < startOfToday) { late.set(task.assigneeUserId, [...(late.get(task.assigneeUserId) ?? []), task]); continue; }
      const link = `/tasks?highlight=${task.id}`;
      if (sentLinks.has(`${task.assigneeUserId}|${link}`)) continue;
      add({ userId: task.assigneeUserId, title: `Task due today: ${task.title}`, body: task.production ? ` · ${task.production.name}` : undefined, link }, `task-${task.id}`);
    }
    for (const [userId, tasks] of late) {
      const n = overdueSummary(tasks.map(t => ({ id: t.id, title: t.title, production: t.production?.name ?? null, dueDate: t.dueDate! })), now);
      if (sentLinks.has(`${userId}|${n.link}`)) continue;
      add({ userId, ...n }, `task-overdue-${userId}`);
    }
  });

  // ── 2. Tasks awaiting sign-off ────────────────────────────────────────────
  await section("sign-offs", async () => {
    const signoffTasks = await prisma.task.findMany({
      where: { status: "awaiting_signoff", signoffUserId: { not: null } },
      select: { id: true, title: true, signoffUserId: true, production: { select: { name: true } } },
    });
    for (const task of signoffTasks) {
      if (!task.signoffUserId) continue;
      const link = `/tasks?highlight=${task.id}`;
      if (sentLinks.has(`${task.signoffUserId}|${link}`)) continue;
      add({ userId: task.signoffUserId, title: `Sign-off needed: ${task.title}`, body: task.production?.name || undefined, link }, `signoff-${task.id}`);
    }
  });

  // ── 3. Key dates in the next 7 days ──────────────────────────────────────
  await section("key dates", async () => {
    const keyDates = await prisma.productionKeyDate.findMany({
      where: { startDate: { gte: now, lte: in7Days } },
      select: {
        id: true, type: true, label: true, startDate: true,
        production: { select: { id: true, name: true, team: { select: { userId: true } } } },
      },
    });
    const KEY_DATE_LABELS: Record<string, string> = {
      first_rehearsal: "First Rehearsal", press_night: "Press Night", opening_night: "Opening Night",
      closing_night: "Closing Night", load_in: "Load In", get_out: "Get Out",
      tech_week: "Technical Rehearsals", dress_rehearsal: "Dress Rehearsal", touring_start: "Touring Start",
      touring_end: "Touring End",
    };
    for (const kd of keyDates) {
      const dateStr = new Date(kd.startDate!).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
      const title = `${kd.production.name} — ${kd.label || KEY_DATE_LABELS[kd.type] || kd.type} on ${dateStr}`;
      for (const member of kd.production.team) {
        if (sentTitles.has(`${member.userId}|${title}`)) continue;
        add({ userId: member.userId, title, link: `/productions/${kd.production.id}?section=schedule` }, `kd-${kd.id}-user-${member.userId}`);
      }
    }
  });

  // ── 4. Invoice to-dos due in the next 3 days ──────────────────────────────
  await section("invoice to-dos", async () => {
    const dueTodos = await prisma.invoiceTodo.findMany({
      where: { done: false, dueDate: { gte: now, lte: in3Days } },
      select: { id: true, client: true, description: true, dueDate: true },
    });
    // One reminder per to-do (not per client: two to-dos for one client each get theirs; audit round 2)
    for (const todo of dueTodos) {
      const dateStr = new Date(todo.dueDate!).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });
      const link = `/finance?tab=todo&todo=${todo.id}`;
      for (const admin of admins) {
        if (sentLinks.has(`${admin.id}|${link}`)) continue;
        add({ userId: admin.id, title: `Invoice due ${dateStr}: ${todo.client}`, body: todo.description || undefined, link }, `todo-${todo.id}-admin-${admin.id}`);
      }
    }
  });

  // ── 4b. Overdue meeting actions, chased with whoever ran the meeting ──────
  // People with a Hub login are already reminded of their own overdue tasks (section 1). Actions
  // given to someone without one ("Sam (venue)") would otherwise never be chased, so the meeting's
  // owner gets one reminder per meeting listing what's overdue and who has it.
  await section("meeting actions", async () => {
    const overdueActions = await prisma.task.findMany({
      where: { meetingId: { not: null }, status: { not: "done" }, dueDate: { lt: startOfToday } },
      select: { title: true, dueDate: true, assigneeName: true, assigneeUser: { select: { name: true } }, createdByUserId: true, meeting: { select: { id: true, title: true, meetingDate: true, productionId: true, createdByUserId: true } } },
      orderBy: { dueDate: "asc" },
    });
    const byMeeting = new Map<number, typeof overdueActions>();
    for (const t of overdueActions) if (t.meeting) byMeeting.set(t.meeting.id, [...(byMeeting.get(t.meeting.id) ?? []), t]);
    for (const [meetingId, acts] of byMeeting) {
      const mt = acts[0].meeting!;
      const owner = mt.createdByUserId ?? acts[0].createdByUserId;
      if (!owner) continue;
      const link = `/productions/${mt.productionId}?section=meetings&meeting=${meetingId}`;
      if (sentLinks.has(`${owner}|${link}`)) continue;
      const day = (d: Date | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" }) : "");
      const lines = acts.slice(0, 8).map(t => `${t.title} (${t.assigneeUser?.name ?? t.assigneeName ?? "no owner"}, due ${day(t.dueDate)})`);
      add({
        userId: owner,
        title: `${acts.length} overdue action${acts.length === 1 ? "" : "s"} from ${mt.title} (${day(mt.meetingDate)})`,
        body: lines.join(" · ") + (acts.length > 8 ? ` · and ${acts.length - 8} more` : ""),
        link,
      }, `meeting-actions-${meetingId}`);
    }
  });

  // ── 4d. Tender deadlines: the deal's owner (else the admins), 7, 3 and 1 days before and on the day
  await section("tenders", async () => {
    const tenders = await prisma.opportunity.findMany({
      where: { stage: { notIn: ["won", "lost"] }, tenderDeadline: { gte: new Date(now.getTime() - 86400e3), lte: new Date(now.getTime() + 8 * 86400e3) } },
      select: { id: true, title: true, tenderDeadline: true, ownerUserId: true, client: { select: { name: true } } },
    });
    for (const t of tenders) {
      const n = daysUntil(t.tenderDeadline!);
      const stage = stageFor(n, [7, 3, 1, 0]);
      if (stage === null) continue;
      const title = `Tender due ${inDays(n)}: ${t.title}`;
      for (const uid of t.ownerUserId ? [t.ownerUserId] : admins.map(a => a.id)) {
        sendOnce({ userId: uid, title, body: [t.client?.name, t.tenderDeadline!.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" })].filter(Boolean).join(" · "), link: `/bd?deal=${t.id}&r=${stage}` }, `tender-${t.id}-${uid}`);
      }
    }
  });

  // ── 4d2. Tenders and bids (4 Dec 2026): the bid lead and team (else the admins), before the
  // tender closes (7, 3, 1 days and on the day) and before clarifications close (3, 1 and on the day)
  await section("tender records", async () => {
    const soon = { gte: new Date(now.getTime() - 86400e3), lte: new Date(now.getTime() + 8 * 86400e3) };
    const bids = await prisma.tender.findMany({
      where: { stage: { in: ["watching", "deciding", "bidding"] }, OR: [{ closesAt: soon }, { clarifyBy: soon }] },
      select: { id: true, title: true, buyer: true, closesAt: true, clarifyBy: true, leadId: true, members: { select: { userId: true } } },
    });
    const fmt = (d: Date) => d.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
    for (const t of bids) {
      const people = [...new Set([...(t.leadId ? [t.leadId] : []), ...t.members.map(m => m.userId)])];
      const to = people.length ? people : admins.map(a => a.id);
      for (const [what, d, stages] of [["closes", t.closesAt, [7, 3, 1, 0]], ["clarify", t.clarifyBy, [3, 1, 0]]] as const) {
        if (!d || d.getTime() < now.getTime()) continue;
        const left = daysUntil(d);
        const stage = stageFor(left, [...stages]);
        if (stage === null) continue;
        const title = (what === "closes" ? `Tender closes ${inDays(left)}: ${t.title}` : `Clarification questions close ${inDays(left)}: ${t.title}`).slice(0, 200);
        for (const uid of to) {
          sendOnce({ userId: uid, title, body: [t.buyer, fmt(d)].filter(Boolean).join(" · "), link: `/tenders/${t.id}?w=${what}&r=${stage}` }, `tender-rec-${t.id}-${what}-${uid}`);
        }
      }
    }
  });

  // ── 4d3. Tender feeds: new notices from Find a Tender and Contracts Finder that match our CPV
  // codes and keywords land under "New matches" on the tenders pipeline. Find a Tender can take
  // minutes, so the check carries on after this job answers; how it went shows on the pipeline.
  // (?feeds=0 skips it: the tests)
  if (req.nextUrl.searchParams.get("feeds") !== "0") startFeeds(now).catch(e => console.error("[tender-feeds]", e));

  // ── 4e. A show from a won deal closed yesterday: nudge whoever won it to follow up ────
  await section("closed shows", async () => {
    const yesterdayUk = ukDay(new Date(now.getTime() - 86400e3));
    const closedShows = await prisma.production.findMany({
      where: { endDate: { gte: new Date(Date.parse(yesterdayUk) - 86400e3), lt: new Date(Date.parse(todayUk) + 86400e3) } },
      select: { id: true, name: true, endDate: true, bdClient: { select: { id: true, name: true } }, fromOpportunity: { select: { ownerUserId: true, client: { select: { id: true, name: true } } } } },
    });
    for (const p of closedShows) {
      if (!p.endDate || ukDay(p.endDate) !== yesterdayUk || !p.fromOpportunity) continue;
      const client = p.fromOpportunity.client ?? p.bdClient;
      const title = `${p.name} closed yesterday: follow up${client ? ` with ${client.name}` : ""}`;
      const link = client ? `/clients/${client.id}` : "/bd";
      for (const uid of p.fromOpportunity.ownerUserId ? [p.fromOpportunity.ownerUserId] : admins.map(a => a.id)) {
        if (sentTitles.has(`${uid}|${title}`)) continue;
        add({ userId: uid, title, body: "A good moment to thank them and ask what's next.", link }, `closed-${p.id}-${uid}`);
      }
    }
  });

  // ── 4f. Health & safety: overdue incident actions to their owner; RIDDOR reports not yet made,
  //        3 days before, on the day and every day after, to the H&S leads and the local staff
  await section("incidents and RIDDOR", async () => {
    const place = (i: { production: { name: string } | null; entity: { name: string } | null }) => i.production?.name ?? i.entity?.name ?? "";
    const lateActions = await prisma.incidentAction.findMany({
      where: { doneAt: null, ownerId: { not: null }, dueDate: { lt: startOfToday }, incident: { status: { not: "closed" } } },
      select: { id: true, text: true, ownerId: true, incident: { select: { id: true, year: true, number: true, productionId: true, production: { select: { name: true } }, entity: { select: { name: true, slug: true } } } } },
    });
    for (const a of lateActions) {
      const title = `Overdue incident action: ${a.text}`.slice(0, 200);
      if (sentTitles.has(`${a.ownerId}|${title}`)) continue;
      add({ userId: a.ownerId!, title, body: `${incidentRef(a.incident)} · ${place(a.incident)}`, link: incidentPath(a.incident) }, `incident-action-${a.id}`);
    }
    const riddorOpen = await prisma.incident.findMany({
      where: { riddorReportedAt: null, riddorDueDate: { lt: new Date(now.getTime() + 5 * 86400e3) }, NOT: { riddor: null }, status: { not: "closed" } },
      select: { id: true, year: true, number: true, productionId: true, entityId: true, riddorDueDate: true, production: { select: { name: true } }, entity: { select: { name: true, slug: true } } },
    });
    if (riddorOpen.length) {
      const leads = await allLeads();
      for (const i of riddorOpen) {
        const due = i.riddorDueDate!;
        const left = daysUntil(due); // UK calendar days: 0 on the deadline day itself
        if (left > 3) continue; // from 3 days before, then every day it's due or late
        const title = `RIDDOR report ${left < 0 ? "overdue" : `due ${inDays(left)}`}: ${incidentRef(i)} ${place(i)}`.slice(0, 200);
        const link = `${incidentPath(i)}&r=${left >= 0 ? stageFor(left, [3, 0]) : `late-${ukDay(now)}`}`; // late: one a day
        const who = [...new Set([...leads, ...(await localStaff(i))])];
        for (const userId of who) {
          sendOnce({ userId, title, body: `Report it to the HSE by ${due.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" })}, then note the date and reference on the report.`, link }, `riddor-${i.id}-${userId}`);
        }
      }
    }
  });

  // ── 4g. Machine refreshers: 30 days before and on the day, to the person and the machine's trainers
  await section("machine refreshers", async () => {
    const soonEnds = await prisma.machineInduction.findMany({
      where: { revokedAt: null, expiresAt: { gte: new Date(now.getTime() - 120 * 86400e3), lt: new Date(now.getTime() + 32 * 86400e3) } },
      select: { id: true, machineId: true, userId: true, personName: true, inductedAt: true, expiresAt: true, machine: { select: { name: true, archived: true, entity: { select: { slug: true } }, trainers: { select: { userId: true } } } } },
    });
    // Only the induction that counts: drop any with a newer one for the same person and machine
    const keyOf = (i: { machineId: number; userId: number | null; personName: string }) => `${i.machineId}|${i.userId ?? `n:${i.personName.toLowerCase()}`}`;
    const latest = new Map<string, Date>();
    const others = soonEnds.length ? await prisma.machineInduction.findMany({ where: { revokedAt: null, machineId: { in: [...new Set(soonEnds.map(i => i.machineId))] } }, select: { machineId: true, userId: true, personName: true, inductedAt: true } }) : [];
    for (const o of others) { const k = keyOf(o); if (!latest.has(k) || latest.get(k)! < o.inductedAt) latest.set(k, o.inductedAt); }
    for (const i of soonEnds) {
      if (i.machine.archived || latest.get(keyOf(i))! > i.inductedAt) continue;
      const left = daysUntil(i.expiresAt!);
      const stage = left < 0 ? (isMondayUk ? `late-${ukDay(now)}` : null) : stageFor(left, [30, 0]); // lapsed: a Monday nudge
      if (stage === null) continue;
      const link = `/spaces/${i.machine.entity.slug}/safety?i=${i.id}&r=${stage}#inductions`;
      const when = left < 0 ? "has lapsed" : left === 0 ? "is due today" : `is due ${inDays(left)} (${i.expiresAt!.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" })})`;
      for (const userId of new Set([i.userId, ...i.machine.trainers.map(t => t.userId)].filter((x): x is number => !!x))) {
        const title = (userId === i.userId ? `Your ${i.machine.name} induction refresher ${when}` : `${i.personName}'s ${i.machine.name} refresher ${when}`).slice(0, 200);
        sendOnce({ userId, title, link, body: left <= 0 ? "Until it's done, the planner and tablet will flag work that needs this machine." : "A trainer can record the refresher on the Safety page." }, `refresher-${i.id}-${userId}`);
      }
    }
  });

  // ── 4h. Equipment checks: 14 days before and on the day, to the workshop's own staff
  await section("equipment checks", async () => {
    const kitChecks = await prisma.equipmentCheck.findMany({
      where: { machine: { archived: false } },
      select: { id: true, kind: true, firstDue: true, machine: { select: { name: true, entityId: true, entity: { select: { slug: true } } } }, records: { orderBy: { doneAt: "desc" }, take: 1, select: { doneAt: true, passed: true, nextDue: true } } },
    });
    const kitStaff = new Map<number, number[]>();
    for (const c of kitChecks) {
      const st = checkState(c, c.records, now);
      if (!st.due) continue;
      const left = daysUntil(st.due);
      const stage = left < 0 ? (isMondayUk ? `late-${ukDay(now)}` : null) : stageFor(left, [14, 0]); // overdue: a Monday nudge
      if (stage === null) continue;
      if (!kitStaff.has(c.machine.entityId)) kitStaff.set(c.machine.entityId, (await prisma.user.findMany({ where: { homeEntityId: c.machine.entityId, role: "member", deactivatedAt: null }, select: { id: true } })).map(u => u.id));
      const title = `${c.machine.name}: ${CHECK_LABEL[c.kind] ?? "check"} ${left < 0 ? "overdue" : `due ${inDays(left)}`}`.slice(0, 200);
      for (const userId of kitStaff.get(c.machine.entityId)!) {
        sendOnce({ userId, title, body: left <= 0 ? "Until it's recorded, the planner and tablet say not to use it." : "Book it in, then record the result on the Safety page.", link: `/spaces/${c.machine.entity.slug}/safety?c=${c.id}&r=${stage}#equipment` }, `kit-${c.id}-${userId}`);
      }
    }
  });

  // ── 4i. Compliance register: renewals and reviews 60, 30 and 7 days before and on the day,
  //        to the item's owner and the admins
  await section("compliance register", async () => {
    const regItems = await prisma.complianceItem.findMany({
      where: { archived: false, OR: [{ expiresAt: { not: null } }, { reviewAt: { not: null } }] },
      select: { id: true, name: true, category: true, expiresAt: true, reviewAt: true, ownerId: true, entity: { select: { shortName: true, name: true } } },
    });
    for (const it of regItems) {
      // Renewal and review each have their own reminders
      for (const [what, d] of [["renewal", it.expiresAt], ["review", it.reviewAt]] as const) {
        if (!d) continue;
        const left = daysUntil(d);
        const stage = left < 0 ? (isMondayUk ? `late-${ukDay(now)}` : null) : stageFor(left, REMIND_DAYS); // overdue: a Monday nudge
        if (stage === null) continue;
        const whose = it.entity ? ` (${it.entity.shortName ?? it.entity.name})` : "";
        const title = `${it.name}${whose}: ${what} ${left < 0 ? "overdue" : `due ${inDays(left)}`}`.slice(0, 200);
        for (const userId of new Set([...(it.ownerId ? [it.ownerId] : []), ...admins.map(u => u.id)])) {
          sendOnce({ userId, title, body: `Upload the new ${what === "renewal" ? "certificate or schedule" : "version"} on the Compliance register when it's done.`, link: `/compliance?item=${it.id}&w=${what}&r=${stage}` }, `compliance-${it.id}-${what}-${userId}`);
        }
      }
    }
  });

  // ── 4i-2. Suppliers' insurance (14 Dec 2026): 30 and 7 days before and on the day, then a Monday nudge
  //          for up to 8 weeks after, to whoever can edit suppliers (the kind needs the Suppliers section)
  await section("supplier insurance", async () => {
    const sups = await prisma.supplier.findMany({
      where: { insuranceExpiry: { not: null, gte: new Date(now.getTime() - 56 * 86400e3), lte: new Date(now.getTime() + 31 * 86400e3) } },
      select: { id: true, name: true, insuranceExpiry: true, insuranceProvider: true },
    });
    if (!sups.length) return;
    const staff = await prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, role: true, permissions: true } });
    const editors = staff.filter(u => canEditSuppliers(u.role, u.permissions)).map(u => u.id);
    for (const sup of sups) {
      const left = daysUntil(sup.insuranceExpiry!);
      const stage = left < 0 ? (isMondayUk ? `late-${ukDay(now)}` : null) : stageFor(left, [30, 7, 0]);
      if (stage === null) continue;
      const title = (left < 0 ? `${sup.name}'s insurance has run out` : `${sup.name}'s insurance runs out ${inDays(left)}`).slice(0, 200);
      for (const userId of editors) {
        sendOnce({ userId, title, body: `Ask them for the new certificate, then put the new date on their supplier record.${sup.insuranceProvider ? ` (${sup.insuranceProvider})` : ""}`, link: `/suppliers?insurance=${sup.id}&r=${stage}` }, `supplier-ins-${sup.id}-${userId}`);
      }
    }
  });

  // ── 4j. Replacing TeamTrack, stage 1d: crew tickets, insurance and passports 60, 30 and 0 days
  //        before they run out (a Monday nudge while overdue, for three months), and freelancers' IR35 reviews
//        (stage 4a), to admins and anyone with the Crew area
  await section("crew expiries", async () => {
    const soon = new Date(now.getTime() + 61 * 86_400_000);
    const stale = new Date(now.getTime() - 90 * 86_400_000); // nudges stop three months after it ran out
    const [quals, insured, passports, staff] = await Promise.all([
      prisma.crewQualification.findMany({ where: { expiresAt: { not: null, lte: soon } }, select: { id: true, kind: true, title: true, expiresAt: true, crew: { select: { id: true, name: true } } } }),
      prisma.crew.findMany({ where: { insuranceExpiry: { not: null, gte: stale, lte: soon } }, select: { id: true, name: true, insuranceExpiry: true, userId: true } }),
      prisma.crewPrivate.findMany({ where: { passportExpiry: { not: null, lte: soon } }, select: { crewId: true, passportExpiry: true, crew: { select: { name: true } } } }),
      prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true, role: true, permissions: true } }),
    ]);
    // Stage 4a: freelancers' IR35 reviews, 12 months after the last
    const ir35 = await prisma.crew.findMany({ where: { workerType: "freelancer", ir35Status: { not: null }, ir35ReviewedAt: { not: null } }, select: { id: true, name: true, ir35ReviewedAt: true } });
    const items: Expiring[] = [
      ...quals.map(q => ({ crewId: q.crew.id, crewName: q.crew.name, what: q.title || (isQualKind(q.kind) ? QUAL_KINDS[q.kind] : "ticket"), expiresAt: q.expiresAt!, ref: `q${q.id}` })),
      ...insured.map(c => ({ crewId: c.id, crewName: c.name, what: "insurance", expiresAt: c.insuranceExpiry!, ref: `ins${c.id}` })),
      ...passports.map(p => ({ crewId: p.crewId, crewName: p.crew.name, what: "passport", expiresAt: p.passportExpiry!, ref: `pp${p.crewId}` })),
      ...ir35.map(c => ({ crewId: c.id, crewName: c.name, what: "IR35 review", expiresAt: ir35ReviewDue(c.ir35ReviewedAt!), ref: `ir35-${c.id}-${c.ir35ReviewedAt!.toISOString().slice(0, 10)}`, review: true }))
        .filter(x => x.expiresAt >= stale && x.expiresAt <= soon),
    ];
    const ids = staff.filter(u => u.role === "admin" || canAccess(parsePerms(u.permissions), "crew", u.role)).map(u => u.id);
    for (const r of crewReminders(items, now, isMondayUk)) for (const userId of ids) sendOnce({ userId, title: r.title, body: r.body, link: r.link }, `${r.key}-${userId}`);
    // 8 Dec 2026: and the person themselves, in the crew app, so they add the new one (Me › Insurance)
    const own = insured.filter(c => c.userId).map(c => ({ crewId: c.id, crewName: c.name, what: "insurance", expiresAt: c.insuranceExpiry!, ref: `ins${c.id}`, userId: c.userId! }));
    for (const r of crewReminders(own, now, isMondayUk)) {
      const c = own.find(x => r.key === `crew-expiry-${x.ref}`);
      if (!c) continue;
      const when = r.title.slice(`${c.crewName}: insurance `.length);
      sendOnce({ userId: c.userId, title: `Your insurance ${when}`, body: "Add your new insurance and certificate in the crew app, under Me › Insurance, so we can keep booking you.", link: `/crew-app/me?${r.link.split("?")[1] ?? ""}` }, `own-${r.key}-${c.userId}`);
    }
  });

  // ── 4k. Group H&S stage 4 (10 Dec 2026): tickets 60, 30 and 0 days before they run out, to the person
  //        and the group H&S leads (admins and the Crew area already get crew tickets above). Staff
  //        tickets kept in Health & safety › Training and tickets go to the person, the leads and admins.
  await section("hs tickets", async () => {
    const soon = new Date(now.getTime() + 61 * 86_400_000);
    const stale = new Date(now.getTime() - 90 * 86_400_000);
    const [quals, staffTickets, leads] = await Promise.all([
      prisma.crewQualification.findMany({ where: { expiresAt: { not: null, gte: stale, lte: soon } }, select: { id: true, kind: true, title: true, expiresAt: true, crew: { select: { id: true, name: true, userId: true } } } }),
      prisma.hsTicket.findMany({ where: { expiresAt: { not: null, gte: stale, lte: soon }, type: { archived: false } }, select: { id: true, title: true, expiresAt: true, userId: true, staffProfileId: true, type: { select: { name: true } } } }),
      hsLeadIds(),
    ]);
    const live = new Set((await prisma.user.findMany({ where: { id: { in: [...leads, ...quals.map(q => q.crew.userId ?? 0), ...staffTickets.map(t => t.userId ?? 0)] }, deactivatedAt: null }, select: { id: true } })).map(u => u.id));
    const names = new Map((await prisma.user.findMany({ where: { id: { in: staffTickets.map(t => t.userId ?? 0) } }, select: { id: true, name: true, email: true } })).map(u => [u.id, u.name || u.email]));
    const profiles = new Map((await prisma.staffProfile.findMany({ where: { id: { in: staffTickets.map(t => t.staffProfileId ?? 0) } }, select: { id: true, name: true } })).map(p => [p.id, p.name]));
    const crewAreaIds = new Set(admins.map(a => a.id)); // admins already have crew tickets from 4j
    const query = (link: string) => link.split("?")[1] ?? "";
    // Crew record tickets: the person (in the crew app) and the leads who didn't get 4j's
    const crewItems: (Expiring & { userId: number | null })[] = quals.map(q => ({ crewId: q.crew.id, crewName: q.crew.name, what: q.title || (isQualKind(q.kind) ? QUAL_KINDS[q.kind] : "ticket"), expiresAt: q.expiresAt!, ref: `q${q.id}`, userId: q.crew.userId }));
    for (const r of crewReminders(crewItems, now, isMondayUk)) {
      const it = crewItems.find(x => r.key === `crew-expiry-${x.ref}`)!;
      if (it.userId && live.has(it.userId)) sendOnce({ userId: it.userId, title: `Your ${it.what} ${r.title.slice(`${it.crewName}: ${it.what} `.length)}`, body: "Add the new one in the crew app, under Me › Tickets, so you can keep being booked for work that needs it.", link: `/crew-app/me?${query(r.link)}` }, `own-ticket-${it.ref}-${it.userId}`);
      for (const userId of leads) if (live.has(userId) && !crewAreaIds.has(userId) && userId !== it.userId) sendOnce({ userId, title: r.title, body: r.body, link: `/health-safety/training?${query(r.link)}` }, `hs-ticket-${it.ref}-${userId}`);
    }
    // Staff tickets
    const staffItems = staffTickets.map(t => ({ crewId: 0, crewName: (t.userId ? names.get(t.userId) : profiles.get(t.staffProfileId ?? 0)) ?? "Someone", what: t.title || t.type.name, expiresAt: t.expiresAt!, ref: `hst${t.id}`, userId: t.userId }));
    for (const r of crewReminders(staffItems, now, isMondayUk)) {
      const it = staffItems.find(x => r.key === `crew-expiry-${x.ref}`)!;
      const link = `/health-safety/training?${query(r.link)}`;
      if (it.userId && live.has(it.userId)) sendOnce({ userId: it.userId, title: `Your ${it.what} ${r.title.slice(`${it.crewName}: ${it.what} `.length)}`, body: "Book the refresher, and send the new card to an H&S lead to update.", link }, `hs-ticket-own-${it.ref}-${it.userId}`);
      for (const userId of new Set([...leads.filter(id => live.has(id)), ...admins.map(a => a.id)])) if (userId !== it.userId) sendOnce({ userId, title: r.title, body: "Update it on Health & safety › Training and tickets once it's renewed.", link }, `hs-ticket-${it.ref}-${userId}`);
    }
  });

  // ── 4l. Group H&S stage 5 (10 Dec 2026): a site check falling due goes to who it's down to, once per
  //        due date; while it's overdue, a Monday nudge to them and the group H&S leads.
  await section("hs checks", async () => {
    const checks = await prisma.hsCheck.findMany({
      where: { archived: false },
      select: { id: true, name: true, place: true, unit: true, firstDue: true, ownerId: true, records: { orderBy: [{ doneAt: "desc" }, { id: "desc" }], take: 1, select: { passed: true, nextDue: true, actionDoneAt: true } } },
    });
    const leads = await hsLeadIds();
    const live = new Set((await prisma.user.findMany({ where: { id: { in: [...leads, ...checks.map(c => c.ownerId ?? 0)] }, deactivatedAt: null }, select: { id: true } })).map(u => u.id));
    for (const c of checks) {
      const st = hsCheckStatus(c, c.records[0] ?? null, now);
      const due = ukDay(st.due);
      const what = `${c.name}${c.place ? ` (${c.place})` : ""}`;
      const link = `/health-safety/checks/${c.id}?log=1&r=${due}`;
      if (st.status === "due" && c.ownerId && live.has(c.ownerId)) sendOnce({ userId: c.ownerId, title: `Check due: ${what}`, body: `Due ${due === todayUk ? "today" : due}. Log it from your phone when it's done.`, link }, `hs-check-${c.id}-${due}`);
      if (st.status === "overdue" && isMondayUk) {
        for (const userId of new Set([...(c.ownerId ? [c.ownerId] : []), ...leads])) if (live.has(userId)) sendOnce({ userId, title: `Check overdue: ${what}`, body: `It was due ${due}.`, link: `${link}-late-${todayUk}` }, `hs-check-late-${c.id}-${todayUk}-${userId}`);
      }
    }
  });

  // ── 4c. Mondays: last week's show-report digest for each show's PSG team ──
  // (?digestFor=YYYY-MM-DD runs it for that week on any day, for testing and catch-up)
  await section("weekly digest", async () => {
    const forced = req.nextUrl.searchParams.get("digestFor");
    if (isMondayUk || forced) {
      const weekStart = forced ? mondayOf(forced) : new Date(mondayOf().getTime() - 7 * 86400e3);
      const weekEnd = new Date(weekStart.getTime() + 7 * 86400e3);
      const shows = await prisma.production.findMany({
        where: { showReports: { some: { reportDate: { gte: weekStart, lt: weekEnd } } } },
        select: { id: true, name: true, team: { select: { user: { select: { id: true, role: true } } } } },
      });
      for (const show of shows) {
        const g = await weekDigest(show.id, weekStart.toISOString().slice(0, 10));
        const link = `/productions/${show.id}?section=reports&digest=${g.week}`;
        const when = weekStart.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
        for (const { user } of show.team) {
          if (user.role !== "admin" && user.role !== "member") continue; // PSG staff
          if (sentLinks.has(`${user.id}|${link}`)) continue;
          add({ userId: user.id, title: `${show.name}: week of ${when}`, body: digestLine(g), link }, `digest-${show.id}-${user.id}`);
        }
      }
    }
  });

  await section("save", async () => { if (queue.length) await deliver(queue); });

  // Meeting polls: links and votes go 90 days after the poll's last time
  await section("old meeting polls", async () => { await deleteOldPolls(now); });
  // Meeting polls: remind people who haven't voted, the day before voting closes
  await section("meeting poll reminders", async () => {
    const soon = await prisma.meetingPoll.findMany({ where: { status: "open", autoRemind: true, closesAt: { gt: now, lte: new Date(now.getTime() + 36 * 3_600_000) } }, select: { id: true, status: true, autoRemind: true, closesAt: true, remindedAt: true } });
    for (const s of soon.filter(x => dueAutoReminder(x, now))) { const p = await loadPoll({ id: s.id }); if (p) await remindNonVoters(p); }
  });

  // What's new: on Mondays, last week's release notes to everyone who has something new (never twice).
  // ?whatsNewFor=YYYY-MM-DD sends that week's on any day (catch-up).
  let whatsNew: unknown = null;
  await section("whats new email", async () => {
    const forced = req.nextUrl.searchParams.get("whatsNewFor");
    if (isMondayUk || (forced && /^\d{4}-\d{2}-\d{2}$/.test(forced))) whatsNew = await sendWeekly({ now, ...(forced ? { week: mondayOfUk(`${forced}T12:00:00Z`) } : {}) });
  });

  // Projections (13 Dec 2026): on Mondays, warn when a company's cash goes below its warning level or the real
  // money so far has drifted from the projection
  await section("projections alerts", async () => { if (isMondayUk) await sendProjectionAlerts(now); });
  // Projections quarterly reviews: a draft for each company when a quarter ends, and a note to prepare it
  await section("projections reviews", async () => { await draftReviews(now); });

  // Marketing bot (stage 1c): next week's batch is drafted in Friday's early run (so it takes in
  // everything up to Thursday night), then the approvers are emailed. Saturday and Sunday catch up
  // if Friday's run was missed. Drafting takes a while, so it carries on after this job replies.
  // Direct posting (stage 1e): connections that have run out show as "Needs reconnecting"
  // Rentals weekly offers (rentals website stage 4, 11 Dec 2026): on Thursdays each rentals space gets a
  // draft offer for the next 4 weeks from Friday, filled with the quiet kit, for the office to approve
  await section("rentals offers", async () => { await thursdayOffers(now); });
  // Stage 5: then the Friday offers email is drafted for Friday 11:30 and its approvers are told
  await section("rentals friday email", async () => { await thursdayEmails(now); });
  // Inter-company charges (stage 2, 11 Dec 2026): this month's PSG ↔ TWS draft from the rules, on the 1st
  // (or the first run after, if one was missed)
  await section("inter-company draft", async () => { await dailyDraft(now); });
  await section("inter-company late", async () => { await dailyLate(now); });
  await section("marketing connections", () => markExpiredChannels(now));
  // Stage 2a: yesterday's figures from LinkedIn and Meta, then the weekly summary (Mondays) and the
  // monthly report (the 1st), emailed to the people set on Marketing › Reports
  await section("marketing figures", async () => {
    const r = await pullRecentMetrics(now);
    if (r.failed.length) console.error("[marketing figures]", r.failed.join("; "));
  });
  // Results by post (14 Dec 2026): each post's own figures for a month after posting (live server only)
  await section("marketing post figures", async () => {
    if (process.env.NODE_ENV !== "production") return;
    const r = await pullPostStats(now);
    if (r.failed) console.error(`[marketing post figures] ${r.failed} couldn't be read`);
  });
  // Stage 2f: online sales from each brand's Shopify shop (off until one is connected)
  await section("marketing shop sales", async () => {
    if (process.env.NODE_ENV !== "production") return;
    const r = await runShops(now);
    if (r.failed.length) console.error("[marketing shop sales]", r.failed.join("; "));
  });
  // Stage 3c: draft review requests for work just finished (live server only; sent only by an approver)
  await section("marketing review requests", async () => {
    if (process.env.NODE_ENV !== "production" || process.env.MARKETING_POSTING === "off") return;
    await findRequests(now);
  });
  // Stage 2b: Search Console, once a week for the latest settled week (Monday, catching up to
  // Wednesday), if Google is connected. Before the reports, so Monday's summary has the positions.
  await section("marketing seo", async () => {
    if (process.env.MARKETING_SEO === "off" || ukWeekday(now) > 2) return;
    const g = await prisma.marketingGoogle.findUnique({ where: { id: 1 }, select: { refreshEnc: true } });
    if (!g?.refreshEnc) return;
    const week = settledWeek(now);
    if (await prisma.marketingKeywordWeek.findFirst({ where: { week: week.start }, select: { id: true } })) return;
    await runSeo(now, { week });
  });
  // Events stage 2.6: a reminder before a venue hold ends
  await section("events venue holds", async () => { await remindHolds(now); });
  // Stage 3d-1: competitor watch, once a week (Monday, catching up to Wednesday), live server only
  await section("marketing competitors", async () => {
    if (process.env.NODE_ENV !== "production" || process.env.MARKETING_COMPETITORS === "off" || ukWeekday(now) > 2) return;
    if (!(await prisma.marketingCompetitor.count({ where: { active: true } }))) return;
    if (await prisma.marketingCompetitorWeek.findUnique({ where: { weekStart: thisWeek(now) }, select: { id: true } })) return;
    await runCompetitors(now);
  });
  // Stage 3d-3: award deadlines, 14, 7 and 2 days before, until it's entered
  await section("marketing awards", async () => { await runAwardReminders(now); });
  // Stage 3e: tell admins once when direct posting has had its clean month
  await section("marketing switch-over", async () => { await checkSwitchOver(now); });
  await section("marketing reports", async () => { await runReports(now); });

  await section("marketing batch", async () => {
    if (ukWeekday(now) < 4) return;
    const week = nextWeekStart(now);
    const batch = await prisma.marketingBatch.findUnique({ where: { weekStart: week }, select: { id: true, builtAt: true, buildingSince: true, approvedAt: true } });
    if (batch?.approvedAt) return;
    if (batch?.builtAt) { await announceBatch(week); return; }
    if (batch?.buildingSince && batch.buildingSince.getTime() > now.getTime() - 10 * 60e3) return;
    const row = await prisma.marketingBatch.upsert({ where: { weekStart: week }, create: { weekStart: week, buildingSince: now }, update: { buildingSince: now }, select: { id: true } });
    void buildBatch(week, { now })
      .then(() => announceBatch(week))
      .catch(e => prisma.marketingBatch.update({ where: { id: row.id }, data: { error: e instanceof Error ? e.message : String(e) } }))
      .finally(() => prisma.marketingBatch.update({ where: { id: row.id }, data: { buildingSince: null } }).catch(() => {}));
  });

  // ── 5. SQLite backup to Cloudflare R2 ────────────────────────────────────
  let backupResult: Record<string, unknown> = { skipped: true };
  try {
    const baseUrl = process.env.NEXTAUTH_URL ?? "http://localhost:3000";
    const backupRes = await fetch(`${baseUrl}/api/backup`, {
      method: "POST",
      headers: secret ? { "x-notify-secret": secret } : {},
    });
    backupResult = await backupRes.json();
  } catch (err) {
    backupResult = { error: String(err) };
  }

  return NextResponse.json({ ok: failed.length === 0, created: failed.includes("save") ? 0 : created.length, items: created, failed, whatsNew, backup: backupResult });
}

// Runs runDaily and records the outcome for the Hub Settings status panel. Rejected callers
// (401/403) aren't runs, so they aren't recorded.
export async function POST(req: NextRequest) {
  let res: Response;
  try {
    res = await runDaily(req);
  } catch (err) {
    await recordRun(prisma, "notify-daily", false, `Crashed: ${err instanceof Error ? err.message : String(err)}`);
    throw err;
  }
  if (res.status === 401 || res.status === 403) return res;
  const body = await res.clone().json().catch(() => ({}));
  const { ok, summary } = summariseDaily(res, body);
  await recordRun(prisma, "notify-daily", ok, summary);
  return res;
}
