// TV screens, stage 2 (14 Dec 2026): the data behind each page. A screen has no login, so these read
// every company's work, but only what's safe on a wall: names, shows, venues and dates, no money,
// no notes, and leave only as "off" (never its kind).
import { prisma } from "@/lib/prisma";
import { crewItems, staffItems } from "@/lib/plannerServer";
import { buildCrew, buildWeek, checkDue, daysSince, dueState, wallNote, londonDay, sortBuilds, storageSites, weekFrom, type TvBuild, type TvDate } from "@/lib/tvScreenCore";
import { BUILD_STAGES, buildStageLabel, headline, normStage } from "@/lib/buildStages";
import { KINDS } from "@/lib/storageCore";
import { readPlan } from "@/lib/crewPlanCore";
import { places, readIds } from "@/lib/crewPickCore";
import { debtorItems } from "@/lib/aged";
import { performanceDates, readOverride, showsText } from "@/lib/performanceCore";
import { appsHealth, appsOverview } from "@/lib/appsFeed";
import { isBuildingResult } from "@/lib/appsFeedCore";
import { agedByParty } from "@/lib/agedCore";

const KEY_DATE_LABELS: Record<string, string> = {
  design_presentation: "Design presentation", pre_production: "Pre-production", first_rehearsal: "First rehearsal",
  rehearsal_period: "Rehearsals", load_in: "Get-in", fit_up: "Fit-up", technical_rehearsal: "Tech", dress_rehearsal: "Dress",
  preview: "Preview", press_night: "Press night", performance: "Performances", get_out: "Get-out", other: "Other",
};
export const PRIVATE = "Private show";
const at = (s: string, end = false) => new Date(`${s}T${end ? "23:59:59" : "00:00:00"}Z`);

/** Today & this week: key dates and tour stops of every live production, today and the next six days. */
/**
 * A show's performance days (with times) between two dates, worked out as the calendar does: a theatre show's
 * weekly pattern from its opening (first preview, press night or performance key date, else its start date)
 * to its closing (get-out, else its last performance, else its end date), plus one-off added shows.
 * Touring shows use their tour stops instead.
 */
type RunProd = {
  isTour: boolean; startDate: Date | null; endDate: Date | null;
  keyDates: { type: string; startDate: Date; endDate: Date | null }[];
  performanceSchedule: { weekPattern: number; matineePattern: number; matinee2Pattern: number | null; showTimes: string | null } | null;
  performanceOverrides: { date: string; type: string; time: string | null }[];
};
function showDays(p: RunProd, from: string, to: string) {
  if (p.isTour) return [];
  const sched = p.performanceSchedule ?? { weekPattern: 0, matineePattern: 0, matinee2Pattern: 0, showTimes: null };
  const hasPattern = !!(sched.weekPattern || sched.matineePattern || sched.matinee2Pattern);
  if (!hasPattern && !p.performanceOverrides.some(o => readOverride(o.type)?.op === "add")) return [];
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  let open: string | null = null, close: string | null = null;
  if (hasPattern) {
    const opening = p.keyDates.find(k => ["preview", "press_night", "performance"].includes(k.type));
    const perfs = p.keyDates.filter(k => k.type === "performance");
    const closing = p.keyDates.find(k => k.type === "get_out") ?? perfs.filter(k => k.endDate).at(-1) ?? perfs.at(-1);
    open = opening ? iso(opening.startDate) : p.startDate ? iso(p.startDate) : null;
    close = closing ? iso(closing.type === "get_out" ? closing.startDate : (closing.endDate ?? closing.startDate)) : p.endDate ? iso(p.endDate) : null;
    if (!open || !close) return [];
  }
  return performanceDates(sched, p.performanceOverrides, open, close).filter(d => d.date >= from && d.date <= to);
}

export async function todayPage(now: Date) {
  const week = weekFrom(now);
  const from = at(week[0]), to = at(week[6], true);
  const prods = await prisma.production.findMany({
    where: { archived: false },
    select: {
      name: true, announcementStatus: true, color: true, internalStatus: true, venue: true, venueRef: { select: { name: true, city: true } },
      // Every key date: this week's are shown, and the run's opening and closing set the performances
      keyDates: { select: { type: true, label: true, startDate: true, endDate: true }, orderBy: { startDate: "asc" } },
      // For performances: the run's start and end, the weekly pattern with times, and one-off changes
      isTour: true, startDate: true, endDate: true,
      performanceSchedule: { select: { weekPattern: true, matineePattern: true, matinee2Pattern: true, showTimes: true } },
      performanceOverrides: { select: { date: true, type: true, time: true } },
      tourStops: {
        where: { OR: [{ loadInDate: { gte: from, lte: to } }, { endDate: { gte: from, lte: to } }, { performanceStart: { lte: to }, performanceEnd: { gte: from } }] },
        select: { loadInDate: true, endDate: true, performanceStart: true, performanceEnd: true, venue: { select: { name: true, city: true } } },
      },
    },
  });
  const dates: TvDate[] = [];
  for (const p of prods) {
    const pencil = p.internalStatus === "pencil";
    // Shows under NDA are never named on a wall screen
    const hide = p.announcementStatus === "nda";
    const show = hide ? PRIVATE : p.name;
    const home = hide ? null : p.venueRef ? [p.venueRef.name, p.venueRef.city].filter(Boolean).join(", ") : p.venue;
    // Performances with their times (18 Dec 2026, Toby): the same days and times as the calendar and schedule
    for (const d of showDays(p, week[0], week[6])) {
      dates.push({ show, what: "Performances", type: "perf", venue: home, color: p.color, pencil, from: d.date, to: d.date, perf: showsText(d.shows) });
    }
    for (const k of p.keyDates.filter(k => k.startDate <= to && (k.endDate ?? k.startDate) >= from)) {
      dates.push({ show, what: k.label || KEY_DATE_LABELS[k.type] || k.type, type: k.type, venue: home, color: p.color, pencil, from: londonDay(k.startDate), to: londonDay(k.endDate ?? k.startDate) });
    }
    for (const t of p.tourStops) {
      const v = hide || !t.venue ? null : [t.venue.name, t.venue.city].filter(Boolean).join(", ");
      if (t.loadInDate) dates.push({ show, what: "Get-in", type: "load_in", venue: v, color: p.color, pencil, from: londonDay(t.loadInDate), to: londonDay(t.loadInDate) });
      if (t.performanceStart) dates.push({ show, what: "Playing", type: "performance", venue: v, color: p.color, pencil, from: londonDay(t.performanceStart), to: londonDay(t.performanceEnd ?? t.performanceStart) });
      if (t.endDate) dates.push({ show, what: "Get-out", type: "get_out", venue: v, color: p.color, pencil, from: londonDay(t.endDate), to: londonDay(t.endDate) });
    }
  }
  const days = buildWeek(dates.filter(d => d.to >= week[0] && d.from <= week[6]), week);
  return { days, ins: days[0].lines.filter(l => l.mark === "in").length, outs: days[0].lines.filter(l => l.mark === "out").length };
}

/** Crew & staff out: who's working on which job today (crew bookings, show crew, staff on shows), and staff off. */
export async function crewPage(now: Date) {
  const today = londonDay(now);
  const [crew, staff] = await Promise.all([crewItems(null, today, today, null), staffItems(null, today, today, null)]);
  const onDay = (it: { from: string; to: string; days?: string[] | null }) => (it.days?.length ? it.days.includes(today) : it.from <= today && it.to >= today);
  const nda = await ndaGroups();
  const [crewNames, staffNames] = await Promise.all([
    crew.size ? prisma.crew.findMany({ where: { id: { in: [...crew.keys()] } }, select: { id: true, name: true } }) : [],
    staff.size ? prisma.user.findMany({ where: { id: { in: [...staff.keys()] }, deactivatedAt: null }, select: { id: true, name: true, email: true } }) : [],
  ]);
  const cName = new Map(crewNames.map(c => [c.id, c.name]));
  const sName = new Map(staffNames.map(u => [u.id, u.name || u.email.split("@")[0]]));
  const work: Parameters<typeof buildCrew>[0] = [];
  const off: Parameters<typeof buildCrew>[1] = [];
  // Staff activities are typed in capitals ("GET IN"): calmer on a wall as "Get in" (short ones like LX stay)
  const calm = (t: string) => (t === t.toUpperCase() && /[A-Z]{2}/.test(t) && /\s/.test(t) ? t.charAt(0) + t.slice(1).toLowerCase() : t);
  const role = (sub: string | null | undefined) => (sub ?? "").split(" · ").filter(s => s && s !== "pencil").map(calm).join(" · ") || null;
  for (const [id, items] of crew) {
    const name = cName.get(id);
    if (!name) continue;
    for (const it of items) if (onDay(it)) work.push({ job: nda.has(it.group) ? PRIVATE : it.label, group: it.group, name, role: role(it.sub), pencil: !!it.pending });
  }
  for (const [id, items] of staff) {
    const name = sName.get(id);
    if (!name) continue;
    for (const it of items) {
      if (!onDay(it)) continue;
      if (it.kind === "leave") { if (!it.pending) off.push({ name, note: it.sub ?? null }); continue; }
      work.push({ job: nda.has(it.group) ? PRIVATE : it.label, group: it.group, name, role: role(it.sub), pencil: !!it.pending });
    }
  }
  return buildCrew(work, off);
}

/** The planner groups (p<production>, cp<crew booking>) of shows under NDA, so their names stay off the wall. */
async function ndaGroups() {
  const prods = await prisma.production.findMany({ where: { announcementStatus: "nda" }, select: { id: true, crewPlans: { select: { id: true } } } });
  return new Set(prods.flatMap(p => [`p${p.id}`, ...p.crewPlans.map(c => `cp${c.id}`)]));
}

// ── Stage 3 (14 Dec 2026) ───────────────────────────────────────────────────────────────────────────

/** TWS builds: confirmed workshop builds not yet delivered, their stages under way and due dates; trailers leaving this week. */
export async function buildsPage(now: Date) {
  const week = weekFrom(now);
  const jobs = await prisma.job.findMany({
    where: { status: "active", OR: [{ jobType: "workshop" }, { stage: { not: null } }], stageRows: { some: { stage: "confirmation", status: "done" } } },
    select: {
      number: true, title: true, endDate: true,
      client: { select: { name: true } },
      forProduction: { select: { name: true, announcementStatus: true } },
      production: { select: { name: true, announcementStatus: true } },
      stageRows: { select: { stage: true, status: true } },
      trailers: { where: { departAt: { gte: at(week[0]), lte: at(week[6], true) } }, select: { trailer: true, haulier: true, departAt: true } },
    },
    take: 200,
  });
  const builds: TvBuild[] = [];
  const leaving: { at: string; build: string; trailer: string; haulier: string | null }[] = [];
  for (const j of jobs) {
    const states = j.stageRows.map(r => ({ stage: r.stage, status: r.status === "done" ? "done" as const : "open" as const }));
    if (states.some(s => s.stage === "delivery" && s.status === "done")) continue;
    const stage = headline(states);
    const show = j.forProduction ?? j.production;
    const hide = show?.announcementStatus === "nda";
    const title = hide ? `${PRIVATE} build` : j.title;
    const sub = hide ? null : [j.client?.name, show && show.name !== j.title ? show.name : null].filter(Boolean).join(" · ") || null;
    const due = j.endDate ? londonDay(j.endDate) : null;
    const open = BUILD_STAGES.filter(b => states.some(s => normStage(s.stage) === b.key && s.status === "open")).map(b => b.label);
    builds.push({ number: j.number, title, sub, stage: stage ? buildStageLabel(stage) : null, open, due, ...dueState(due, stage, week) });
    for (const t of j.trailers) if (t.departAt) leaving.push({ at: t.departAt.toISOString(), build: title, trailer: t.trailer, haulier: t.haulier });
  }
  const list = sortBuilds(builds);
  leaving.sort((a, b) => a.at.localeCompare(b.at));
  return { builds: list, late: list.filter(b => b.late).length, soon: list.filter(b => b.soon).length, leaving };
}

/** Yard & storage: spaces in use, and storage and rentals going in and out today and this week. */
export async function yardPage(now: Date, place: string) {
  const week = weekFrom(now);
  const from = at(week[0]), to = at(week[6], true);
  const sites = storageSites(place);
  const siteOf = (kind: string) => (KINDS[kind as keyof typeof KINDS]?.inside ? "unit2" : "yard");
  const [spaces, arriving, requests, ending, hiresOut, hiresBack] = await Promise.all([
    prisma.storageSpace.findMany({ where: { planned: false }, select: { kind: true, outOfUse: true, bookings: { where: { booking: { status: { in: ["confirmed", "live", "ending"] } } }, select: { id: true } } } }),
    prisma.storageBooking.findMany({ where: { status: "confirmed", startDate: { gte: from, lte: to } }, select: { number: true, startDate: true, client: { select: { name: true } }, contactName: true, spaces: { select: { space: { select: { code: true, kind: true } } } } } }),
    prisma.storageItemRequest.findMany({ where: { status: "open", wantedOn: { gte: from, lte: to } }, select: { wantedOn: true, _count: { select: { items: true } }, booking: { select: { number: true, client: { select: { name: true } }, contactName: true, spaces: { select: { space: { select: { kind: true } } } } } } } }),
    prisma.storageBooking.findMany({ where: { status: "ending", endDate: { gte: from, lte: to } }, select: { number: true, endDate: true, client: { select: { name: true } }, contactName: true, spaces: { select: { space: { select: { code: true, kind: true } } } } } }),
    prisma.rentalHire.findMany({ where: { status: { in: ["confirmed", "out"] }, outDate: { gte: from, lte: to } }, select: { number: true, title: true, outDate: true, delivery: true } }),
    prisma.rentalHire.findMany({ where: { status: { in: ["confirmed", "out"] }, returnDate: { gte: from, lte: to } }, select: { number: true, title: true, returnDate: true } }),
  ]);
  const count = (site: "yard" | "unit2") => {
    const mine = spaces.filter(s => siteOf(s.kind) === site && !s.outOfUse);
    return { total: mine.length, used: mine.filter(s => s.bookings.length > 0).length };
  };
  const shows = (spaceKinds: string[]) => spaceKinds.length === 0 || spaceKinds.some(k => sites[siteOf(k)]);
  const who = (b: { client: { name: string } | null; contactName: string | null }) => b.client?.name ?? b.contactName ?? null;
  const codes = (b: { spaces: { space: { code: string } }[] }) => b.spaces.map(s => s.space.code).join(", ");
  const dates: TvDate[] = [];
  const add = (day: Date, what: string, type: string, show: string, venue: string | null) => { const d = londonDay(day); dates.push({ show, what, type, venue, color: null, pencil: false, from: d, to: d }); };
  for (const b of arriving) if (shows(b.spaces.map(s => s.space.kind))) add(b.startDate, "Storage in", "load_in", [b.number, who(b)].filter(Boolean).join(" · "), codes(b) || null);
  for (const r of requests) if (shows(r.booking.spaces.map(s => s.space.kind))) add(r.wantedOn, "Items out", "get_out", [r.booking.number, who(r.booking)].filter(Boolean).join(" · "), r._count.items ? `${r._count.items} item${r._count.items === 1 ? "" : "s"}` : null);
  for (const b of ending) if (b.endDate && shows(b.spaces.map(s => s.space.kind))) add(b.endDate, "Clearing out", "get_out", [b.number, who(b)].filter(Boolean).join(" · "), codes(b) || null);
  for (const h of hiresOut) add(h.outDate, "Hire out", "get_out", `${h.number} ${h.title}`, h.delivery === "delivery" ? "We deliver" : h.delivery === "collection" ? "Collection" : null);
  for (const h of hiresBack) add(h.returnDate, "Hire back", "load_in", `${h.number} ${h.title}`, null);
  const days = buildWeek(dates, week);
  return { days, yard: sites.yard ? count("yard") : null, unit2: sites.unit2 ? count("unit2") : null };
}

// ── Stage 4 (14 Dec 2026) ───────────────────────────────────────────────────────────────────────────

const INCIDENT_KIND: Record<string, string> = { accident: "Accident", near_miss: "Near miss", dangerous_occurrence: "Dangerous occurrence", ill_health: "Ill health", property_damage: "Property damage" };

/**
 * H&S notices: days since the last accident, open incidents (kind, place and date only: never who or what
 * happened), overdue H&S actions, and site checks overdue or due this week. A screen in a company's look
 * counts that company's incidents; others count the whole group.
 */
export async function hsPage(now: Date, entityId: number | null) {
  const week = weekFrom(now);
  const scope = entityId ? { entityId } : {};
  const [lastAccident, open, incidentActions, checks] = await Promise.all([
    prisma.incident.findFirst({ where: { ...scope, kind: "accident" }, orderBy: { occurredAt: "desc" }, select: { occurredAt: true } }),
    prisma.incident.findMany({ where: { ...scope, status: { in: ["open", "investigating"] } }, orderBy: { occurredAt: "desc" }, select: { kind: true, occurredAt: true, location: true, venueName: true, status: true }, take: 50 }),
    prisma.incidentAction.count({ where: { doneAt: null, dueDate: { lt: at(week[0]) }, incident: scope } }),
    prisma.hsCheck.findMany({ where: { archived: false }, select: { name: true, place: true, firstDue: true, records: { orderBy: { doneAt: "desc" }, take: 1, select: { doneAt: true, nextDue: true, passed: true, actionText: true, actionDoneAt: true, actionDue: true } } } }),
  ]);
  const checkActions = checks.filter(c => { const r = c.records[0]; return r && !r.passed && r.actionText && !r.actionDoneAt && r.actionDue && r.actionDue < at(week[0]); }).length;
  const due = checks.map(c => ({ name: c.name, place: c.place, due: londonDay(checkDue(c.firstDue, c.records)), failed: !!c.records[0] && !c.records[0].passed && !c.records[0].actionDoneAt }))
    .filter(c => c.due <= week[6]).sort((a, b) => a.due.localeCompare(b.due));
  return {
    daysSinceAccident: daysSince(lastAccident?.occurredAt ?? null, now),
    open: open.map(i => ({ kind: INCIDENT_KIND[i.kind] ?? i.kind, when: londonDay(i.occurredAt), where: i.venueName || i.location || null, investigating: i.status === "investigating" })),
    actionsOverdue: incidentActions + checkActions,
    checks: due.map(c => ({ ...c, overdue: c.due < week[0] })),
  };
}

/** What's new: the latest notes everyone may see, from the last three weeks. */
export async function whatsNewPage(now: Date) {
  const notes = await prisma.releaseNote.findMany({ where: { published: true, shippedAt: { gte: new Date(now.getTime() - 21 * 86400e3), lte: now } }, orderBy: { shippedAt: "desc" }, select: { title: true, summary: true, shippedAt: true, access: true, published: true }, take: 30 });
  return notes.filter(wallNote).slice(0, 4).map(n => ({ title: n.title, summary: n.summary.length > 260 ? `${n.summary.slice(0, 257).replace(/\s+\S*$/, "")}…` : n.summary, when: londonDay(n.shippedAt) }));
}

/** "today", "tomorrow", else "Wed 16 Dec". */
const shortDay = (day: string, week: string[]) => (day === week[0] ? "today" : day === week[1] ? "tomorrow" : new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }));

/** Needs you, team-wide: company insurances and the like running out, and crew bookings this week with places to fill. */
export async function needsPage(now: Date) {
  const week = weekFrom(now);
  const soon = new Date(now.getTime() + 30 * 86400e3);
  const [renewals, plans] = await Promise.all([
    prisma.complianceItem.findMany({ where: { archived: false, OR: [{ expiresAt: { lte: soon } }, { reviewAt: { lte: soon } }] }, select: { name: true, category: true, expiresAt: true, reviewAt: true, entity: { select: { shortName: true, name: true } } }, take: 30 }),
    prisma.crewPlan.findMany({ where: { isTemplate: false, status: { in: ["pencil", "confirmed"] } }, select: { name: true, content: true, production: { select: { announcementStatus: true } }, picks: { select: { id: true, roleId: true, dayIds: true, status: true } } }, take: 300, orderBy: { updatedAt: "desc" } }),
  ]);
  const items: { text: string; sub: string | null; late: boolean; sort: string }[] = [];
  for (const r of renewals) {
    const d = r.expiresAt && (!r.reviewAt || r.expiresAt <= r.reviewAt) ? r.expiresAt : r.reviewAt;
    if (!d) continue;
    const day = londonDay(d), late = day < week[0];
    const kind = r.expiresAt === d ? (late ? "Ran out" : "Runs out") : (late ? "Review was due" : "Review due");
    items.push({ text: `${r.name}${r.entity ? ` (${r.entity.shortName || r.entity.name})` : ""}`, sub: `${kind} ${shortDay(day, week)}`, late, sort: day });
  }
  for (const p of plans) {
    const content = readPlan(p.content);
    const picks = p.picks.map(k => ({ ...k, dayIds: readIds(k.dayIds) }));
    const dayDate = new Map(content.days.map(d => [d.id, d.date]));
    const gaps = places(content, picks).filter(x => x.open > 0 && (dayDate.get(x.dayId) ?? "") >= week[0] && (dayDate.get(x.dayId) ?? "") <= week[6]);
    if (!gaps.length) continue;
    const open = gaps.reduce((n, g) => n + g.open, 0);
    const first = gaps.map(g => dayDate.get(g.dayId)!).sort()[0];
    const name = p.production?.announcementStatus === "nda" ? `${PRIVATE} crew` : p.name;
    items.push({ text: name, sub: `${open} crew place${open === 1 ? "" : "s"} to fill, from ${shortDay(first, week)}`, late: first === week[0], sort: first });
  }
  return items.sort((a, b) => Number(b.late) - Number(a.late) || a.sort.localeCompare(b.sort)).map(({ text, sub, late }) => ({ text, sub, late }));
}

// ── Stage 5 (14 Dec 2026): Money, PSG London and PSG Stoke office screens only, when ticked ────────────

/**
 * Money: what clients owe and how much is overdue (the same sums as Finance's Money owed), the clients most
 * overdue, what's been paid in this month, bills waiting for approval and shows with budget lines over.
 * A screen in a company's look shows that company's; others the whole group.
 */
export async function moneyPage(now: Date, entityId: number | null) {
  const monthStart = at(`${londonDay(now).slice(0, 7)}-01`);
  const entity = entityId ?? null;
  const [items, paid, waiting, over] = await Promise.all([
    debtorItems(entity),
    prisma.companyInvoice.findMany({ where: { type: "sales", kind: "invoice", status: "paid", paidAt: { gte: monthStart }, ...(entity ? { entityId: entity } : {}) }, select: { netAmount: true, vatAmount: true } }),
    prisma.companyInvoice.count({ where: { type: "purchase", approval: { in: ["waiting", "queried"] }, status: { not: "void" }, ...(entity ? { entityId: entity } : {}) } }),
    prisma.budgetLine.findMany({ where: { alertLevel: 100, production: { archived: false, ...(entity ? { entityId: entity } : {}) } }, select: { production: { select: { id: true, name: true, announcementStatus: true } } }, take: 200 }),
  ]);
  const parties = agedByParty(items, now);
  const owed = parties.reduce((n, p) => n + p.total, 0);
  const overdueOf = (p: (typeof parties)[number]) => p.total - p.bands.not_due;
  const overdue = parties.reduce((n, p) => n + overdueOf(p), 0);
  const shows = new Map<number, string>();
  for (const b of over) shows.set(b.production.id, b.production.announcementStatus === "nda" ? PRIVATE : b.production.name);
  const r0 = (n: number) => Math.round(n);
  return {
    owed: r0(owed), overdue: r0(overdue),
    overdueCount: parties.filter(p => overdueOf(p) > 0.5).length,
    paidThisMonth: r0(paid.reduce((n, i) => n + i.netAmount + i.vatAmount, 0)),
    billsWaiting: waiting,
    late: parties.filter(p => overdueOf(p) > 0.5).slice(0, 6).map(p => ({ party: p.party, amount: r0(overdueOf(p)), days: Math.max(0, p.oldestDays) })),
    overBudget: [...shows.values()].sort(),
  };
}

// ── Apps (14 Dec 2026): PSG's own apps, PSG London and PSG Stoke office screens only ───────────────────────

/**
 * Each app: up or down, paying customers, trials, new this month and how many items are waiting for PSG staff.
 * Numbers only: never a customer's name, an inbox title or a failed bill's account. Income (monthly recurring,
 * billed and paid this month, failed payments) only when `income` (an office screen with money ticked).
 * Uses the Apps space's own copies (kept a minute), so screens don't add to the apps' load.
 */
export async function appsPage(income: boolean) {
  const [o, health] = await Promise.all([appsOverview(), appsHealth()]);
  const pounds = (p: number | null | undefined) => (p == null ? null : Math.round(p / 100));
  const apps = o.apps.map(r => {
    const h = health.find(x => x.key === r.key);
    const building = isBuildingResult(r);
    const up = h?.ok ? h.data.ok && h.data.db.ok : null; // null: no health answer (not connected yet)
    const d = r.ok ? r.data : null;
    return {
      key: r.key, name: r.name, colour: r.colour, building, connected: r.ok,
      up: building ? null : up,
      errors24h: h?.ok ? (h.data.errors24h ?? null) : null,
      paying: d?.customers.paying ?? null, trial: d?.customers.trial ?? null, newThisMonth: d?.customers.newThisMonth ?? null,
      waiting: d ? d.inbox.length : null,
      income: income && d ? {
        recurring: pounds(d.money.recurringPence), billed: pounds(d.money.thisMonth.billedPence), paid: pounds(d.money.thisMonth.paidPence),
        failed: (d.failedBills ?? []).length,
      } : null,
    };
  });
  // No app answering: totals are unknown (null), not 0
  const anyConnected = apps.some(a => a.connected);
  const sum = (f: (a: (typeof apps)[number]) => number | null) => (anyConnected ? apps.reduce((n, a) => n + (f(a) ?? 0), 0) : null);
  return {
    apps,
    down: apps.filter(a => a.up === false).length,
    paying: sum(a => a.paying), trial: sum(a => a.trial), newThisMonth: sum(a => a.newThisMonth), waiting: sum(a => a.waiting),
    recurring: income ? sum(a => a.income?.recurring ?? null) : null,
  };
}
