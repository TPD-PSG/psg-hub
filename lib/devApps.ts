// Apps development (15 Dec 2026), server side: the apps from the database (the 17 starting apps are added the
// first time the list is empty, so an app deleted later never comes back), changing one with its history line.
// Who may look or change is checked by the caller (lib/appsFeed.ts: the Apps tick; changes need "Can act in the apps").
import { prisma } from "@/lib/prisma";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { DEV_APPS_SEED, DEV_LINKS, WHITEBOARDS, columnLabel, describeChange, parseRoadmapImport, toRoadView, toView, type DevAppPatch, type DevAppView, type RoadColumn, type RoadmapPatch, type RoadmapImport, type RoadmapItemView, toWorkView, weeksTaken, workLabel, type WorkItemView, type WorkPatch, type WorkStatus, addDays, dayText, mondayOf, noticeTeamsText, rangeText, toNoticeView, weeksFrom, DEFAULT_EMERGENCIES, type BlockKind, type BlockView, type ClosedWeekView, type NoticePatch, type NoticeView } from "@/lib/devAppsCore";
import { londonToday } from "@/lib/today";
import { HOSTING, LAUNCH_CHECKLIST, PAYMENTS, costLine, costTotal, costsMissing, mergeDomains, type AppRevenueView, type CostLineView, type DomainPatch, type DomainView, type LaunchItemView, type LaunchPatch } from "@/lib/devAppsCore";
import { SUPPORT_EMAILS, matchApp, releaseWhatsNew, reportKindLabel, reportOpen, reportStatusLabel, type ReleasePatch, type ReleaseView, type ReportKind, type ReportPatch, type ReportView } from "@/lib/devAppsCore";

// Later stages' starting values (also set by their migrations on databases that already had the apps)
const SEED_EXTRA: Record<string, Record<string, unknown>> = {
  ticketnest: { psgLine: false, statusPage: true, checkUrl: "https://ticketnest.uk" }, // stages 8 and 9
  stagestruck: { childrensData: true }, // stage 8
};
let seeded = false;
/** Add the starting apps if there are none yet (once per server start; safe to call on every page). */
export async function ensureDevApps(): Promise<void> {
  if (seeded) return;
  if ((await prisma.devApp.count()) === 0) {
    for (const [i, s] of DEV_APPS_SEED.entries()) {
      const { domains, ...rest } = s;
      await prisma.devApp.upsert({
        where: { key: s.key }, update: {},
        create: { ...rest, domains: JSON.stringify(domains ?? []), whiteboardUrl: WHITEBOARDS[s.key] ?? null, supportEmail: SUPPORT_EMAILS[s.key] ?? null, hosting: HOSTING[s.key] ?? null, payments: PAYMENTS[s.key] ?? null, ...SEED_EXTRA[s.key], sortOrder: (i + 1) * 10, stageChangedAt: new Date() } as Parameters<typeof prisma.devApp.create>[0]["data"],
      });
    }
    // Stage 10's starting links (its migration added them where the apps already existed)
    const ids = new Map((await prisma.devApp.findMany({ select: { id: true, key: true } })).map(a => [a.key, a.id]));
    for (const l of DEV_LINKS) {
      const fromAppId = ids.get(l.from), toAppId = ids.get(l.to);
      if (fromAppId && toAppId) await prisma.devAppLink.upsert({ where: { fromAppId_toAppId: { fromAppId, toAppId } }, update: {}, create: { fromAppId, toAppId, note: l.note } });
    }
    await prisma.devAppLog.create({ data: { action: "created", detail: `The ${DEV_APPS_SEED.length} starting apps added`, source: "hub" } });
  }
  seeded = true;
}

export async function listDevApps(): Promise<DevAppView[]> {
  await ensureDevApps();
  const rows = await prisma.devApp.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  return rows.map(toView);
}

export async function getDevApp(key: string): Promise<DevAppView | null> {
  if (!/^[a-z0-9-]{1,40}$/.test(key)) return null;
  await ensureDevApps();
  const r = await prisma.devApp.findUnique({ where: { key } });
  return r ? toView(r) : null;
}

/** The pinned apps for the menu (name and key only). */
export async function pinnedDevApps(): Promise<{ key: string; name: string }[]> {
  await ensureDevApps();
  return prisma.devApp.findMany({ where: { pinned: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { key: true, name: true } });
}

export type DevActor = { id: number; name: string; source?: "hub" | "claude" | "connector" };

/** Change an app and write the history line (nothing written if nothing really changed). */
export async function updateDevApp(key: string, patch: DevAppPatch, by: DevActor): Promise<DevAppView | null> {
  const before = await prisma.devApp.findUnique({ where: { key } });
  if (!before) return null;
  const detail = describeChange(before as unknown as Record<string, unknown>, patch);
  if (!detail) return toView(before);
  const stageMoved = patch.stage && patch.stage !== before.stage;
  const [after] = await prisma.$transaction([
    prisma.devApp.update({ where: { key }, data: { ...patch, ...(stageMoved ? { stageChangedAt: new Date() } : {}) } }),
    prisma.devAppLog.create({ data: { appId: before.id, userId: by.id, userName: by.name, source: by.source ?? "hub", action: stageMoved && Object.keys(patch).length === 1 ? "stage" : "edit", detail } }),
  ]);
  return toView(after);
}

/** The latest history lines for one app. */
export async function devAppHistory(appId: number, take = 20) {
  const rows = await prisma.devAppLog.findMany({ where: { appId }, orderBy: { createdAt: "desc" }, take });
  return rows.map(r => ({ id: r.id, at: r.createdAt.toISOString(), who: r.userName ?? "Hub", source: r.source, detail: r.detail }));
}

// ── Stage 2: roadmaps ─────────────────────────────────────────────────────────────────────────────────────
export async function roadmapFor(appId: number): Promise<RoadmapItemView[]> {
  const rows = await prisma.devRoadmapItem.findMany({ where: { appId }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  return rows.map(toRoadView);
}

/** Every app's Now column (for a group's roadmap and the all-apps page). */
export async function nowItems(): Promise<RoadmapItemView[]> {
  const rows = await prisma.devRoadmapItem.findMany({ where: { column: "now" }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  return rows.map(toRoadView);
}

const log = (appId: number | null, by: DevActor, action: string, detail: string) =>
  prisma.devAppLog.create({ data: { appId, userId: by.id, userName: by.name, source: by.source ?? "hub", action, detail: detail.slice(0, 1000) } });

/** The end of a column (new and moved items go to the bottom). */
async function endOf(appId: number, column: string) {
  const last = await prisma.devRoadmapItem.findFirst({ where: { appId, column }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  return (last?.sortOrder ?? 0) + 10;
}

export async function addRoadmapItem(appId: number, patch: RoadmapPatch, by: DevActor): Promise<RoadmapItemView> {
  const column = patch.column ?? "later";
  const row = await prisma.devRoadmapItem.create({ data: { appId, column, title: patch.title!, note: patch.note ?? null, label: patch.label ?? null, sortOrder: await endOf(appId, column), source: by.source ?? "hub", createdBy: by.id } });
  await log(appId, by, "roadmap", `Roadmap: added "${row.title}" to ${columnLabel(column)}`);
  return toRoadView(row);
}

export async function updateRoadmapItem(appId: number, id: number, patch: RoadmapPatch, by: DevActor): Promise<RoadmapItemView | null> {
  const before = await prisma.devRoadmapItem.findFirst({ where: { id, appId } });
  if (!before) return null;
  const moved = patch.column && patch.column !== before.column;
  const row = await prisma.devRoadmapItem.update({ where: { id }, data: { ...patch, ...(moved ? { sortOrder: await endOf(appId, patch.column!) } : {}) } });
  const what = moved ? `moved "${row.title}" from ${columnLabel(before.column)} to ${columnLabel(row.column)}` : `changed "${row.title}"`;
  await log(appId, by, "roadmap", `Roadmap: ${what}`);
  return toRoadView(row);
}

/** Put a column's items in this order (ids not in the column are ignored). */
export async function reorderRoadmap(appId: number, column: RoadColumn, ids: number[]): Promise<void> {
  const inCol = new Set((await prisma.devRoadmapItem.findMany({ where: { appId, column }, select: { id: true } })).map(r => r.id));
  const order = ids.filter(i => inCol.has(i));
  await prisma.$transaction(order.map((id, i) => prisma.devRoadmapItem.update({ where: { id }, data: { sortOrder: (i + 1) * 10 } })));
}

export async function deleteRoadmapItem(appId: number, id: number, by: DevActor): Promise<boolean> {
  const before = await prisma.devRoadmapItem.findFirst({ where: { id, appId } });
  if (!before) return false;
  await prisma.devRoadmapItem.delete({ where: { id } });
  await log(appId, by, "roadmap", `Roadmap: removed "${before.title}" from ${columnLabel(before.column)}`);
  return true;
}

// ── Bringing a Whiteboard roadmap across (content/app-roadmaps/<key>.json, read from the board once) ────────
const IMPORT_DIR = () => join(process.cwd(), "content", "app-roadmaps");
export async function whiteboardImport(key: string): Promise<RoadmapImport | null> {
  if (!/^[a-z0-9-]{1,40}$/.test(key)) return null;
  const raw = await readFile(join(IMPORT_DIR(), `${key}.json`), "utf8").then(t => JSON.parse(t) as unknown, () => null);
  return parseRoadmapImport(raw, key);
}

/** Add the Whiteboard's items to the app's roadmap (only once: refused if already moved). */
export async function moveWhiteboardIn(key: string, by: DevActor): Promise<{ added: number } | { error: string }> {
  const app = await prisma.devApp.findUnique({ where: { key } });
  if (!app) return { error: "No such app" };
  if (app.roadmapMovedAt) return { error: "This app's Whiteboard has already been brought in" };
  const data = await whiteboardImport(key);
  if (!data || data.items.length === 0) return { error: "There's no Whiteboard copy ready for this app yet" };
  const start = new Map<RoadColumn, number>();
  for (const c of ["now", "next", "later", "done"] as RoadColumn[]) start.set(c, await endOf(app.id, c));
  // Claimed first, so pressing twice can't bring it in twice
  const claimed = await prisma.devApp.updateMany({ where: { id: app.id, roadmapMovedAt: null }, data: { roadmapMovedAt: new Date() } });
  if (claimed.count === 0) return { error: "This app's Whiteboard has already been brought in" };
  await prisma.devRoadmapItem.createMany({
    data: data.items.map(i => {
      const n = start.get(i.column)!; start.set(i.column, n + 10);
      return { appId: app.id, column: i.column, title: i.title, note: i.note, label: i.label, sortOrder: n, source: "whiteboard", createdBy: by.id };
    }),
  });
  await log(app.id, by, "roadmap", `Roadmap: ${data.items.length} items brought in from the Whiteboard`);
  return { added: data.items.length };
}

// ── Stage 3: work and build briefs ─────────────────────────────────────────────────────────────────────────
const WORK_INCLUDE = { roadmapItem: { select: { title: true } }, app: { select: { key: true } } } as const;

export async function workFor(appId: number): Promise<WorkItemView[]> {
  const rows = await prisma.devWorkItem.findMany({ where: { appId }, include: WORK_INCLUDE, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  return rows.map(toWorkView);
}

async function workEnd(appId: number, status: string) {
  const last = await prisma.devWorkItem.findFirst({ where: { appId, status }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  return (last?.sortOrder ?? 0) + 10;
}
/** A roadmap item may only be linked if it's this app's. */
async function checkRoadmapLink(appId: number, patch: WorkPatch): Promise<string | null> {
  if (patch.roadmapItemId == null) return null;
  const ok = await prisma.devRoadmapItem.findFirst({ where: { id: patch.roadmapItemId, appId }, select: { id: true } });
  return ok ? null : "That roadmap item isn't on this app";
}
/** Started and done dates follow the column: Building starts the clock, Done stops it and works out the weeks. */
function timing(before: { status: string; startedAt: Date | null; doneAt: Date | null; actualWeeks: number | null } | null, patch: WorkPatch) {
  const status = patch.status ?? before?.status;
  const now = new Date();
  const out: { startedAt?: Date | null; doneAt?: Date | null; actualWeeks?: number | null } = {};
  if ((status === "building" || status === "testing" || status === "done") && !before?.startedAt) out.startedAt = now;
  if (status === "done" && before?.status !== "done") {
    out.doneAt = now;
    const started = before?.startedAt ?? out.startedAt ?? now;
    if (patch.actualWeeks === undefined && before?.actualWeeks == null) out.actualWeeks = weeksTaken(started, now);
  }
  if (before?.status === "done" && status && status !== "done") out.doneAt = null;
  return out;
}

/** Stage 10: only real apps, and never the work's own app, go in "affects". */
async function cleanAffects(appId: number, patch: WorkPatch) {
  if (patch.affects === undefined) return;
  const keys: string[] = JSON.parse(patch.affects);
  const real = keys.length ? await prisma.devApp.findMany({ where: { key: { in: keys }, id: { not: appId } }, select: { key: true } }) : [];
  patch.affects = JSON.stringify(keys.filter(k => real.some(r => r.key === k)));
}

export async function addWork(appId: number, patch: WorkPatch, by: DevActor): Promise<WorkItemView | { error: string }> {
  await cleanAffects(appId, patch);
  const bad = await checkRoadmapLink(appId, patch);
  if (bad) return { error: bad };
  const status = patch.status ?? "to_plan";
  const row = await prisma.devWorkItem.create({
    data: { ...patch, title: patch.title!, status, appId, sortOrder: await workEnd(appId, status), source: by.source ?? "hub", createdBy: by.id, ...timing(null, patch) },
    include: WORK_INCLUDE,
  });
  await log(appId, by, "work", `Work: added "${row.title}" to ${workLabel(status)}`);
  return toWorkView(row);
}

export async function updateWork(appId: number, id: number, patch: WorkPatch, by: DevActor): Promise<WorkItemView | { error: string } | null> {
  const before = await prisma.devWorkItem.findFirst({ where: { id, appId } });
  if (!before) return null;
  await cleanAffects(appId, patch);
  const bad = await checkRoadmapLink(appId, patch);
  if (bad) return { error: bad };
  const moved = patch.status && patch.status !== before.status;
  const row = await prisma.devWorkItem.update({
    where: { id },
    data: { ...patch, ...timing(before, patch), ...(moved ? { sortOrder: await workEnd(appId, patch.status!) } : {}) },
    include: WORK_INCLUDE,
  });
  const bits: string[] = [];
  if (moved) bits.push(`moved "${row.title}" from ${workLabel(before.status)} to ${workLabel(row.status)}`);
  if (patch.brief !== undefined && patch.brief !== before.brief) bits.push(`${before.brief ? "changed" : "saved"} the brief for "${row.title}"`);
  if (patch.affects !== undefined && patch.affects !== before.affects) bits.push(`"${row.title}" affects ${JSON.parse(patch.affects).join(", ") || "no other apps"}`);
  if (!bits.length) bits.push(`changed "${row.title}"`);
  await log(appId, by, "work", `Work: ${bits.join("; ")}`);
  return toWorkView(row);
}

export async function reorderWork(appId: number, status: WorkStatus, ids: number[]): Promise<void> {
  const inCol = new Set((await prisma.devWorkItem.findMany({ where: { appId, status }, select: { id: true } })).map(r => r.id));
  const order = ids.filter(i => inCol.has(i));
  await prisma.$transaction(order.map((id, i) => prisma.devWorkItem.update({ where: { id }, data: { sortOrder: (i + 1) * 10 } })));
}

export async function deleteWork(appId: number, id: number, by: DevActor): Promise<boolean> {
  const before = await prisma.devWorkItem.findFirst({ where: { id, appId } });
  if (!before) return false;
  await prisma.devWorkItem.delete({ where: { id } });
  await log(appId, by, "work", `Work: removed "${before.title}"`);
  return true;
}

// ── Stage 4: dev schedule, closed weeks and Hub notices ───────────────────────────────────────────────────
export async function scheduleFor(from: string, count: number): Promise<{ weeks: string[]; blocks: BlockView[]; closed: ClosedWeekView[]; notices: NoticeView[] }> {
  const weeks = weeksFrom(from, count);
  const [first, last] = [weeks[0], weeks[weeks.length - 1]];
  const [blocks, closed, notices] = await Promise.all([
    prisma.devScheduleBlock.findMany({ where: { weekStart: { gte: first, lte: last } }, include: { app: { select: { key: true } }, workItem: { select: { title: true } } }, orderBy: [{ weekStart: "asc" }, { id: "asc" }] }),
    prisma.devClosedWeek.findMany({ where: { weekStart: { gte: first, lte: last } }, orderBy: { weekStart: "asc" } }),
    prisma.hubNotice.findMany({ where: { cancelledAt: null, startsOn: { lte: addDays(last, 6) }, endsOn: { gte: first } }, orderBy: { startsOn: "asc" } }),
  ]);
  return {
    weeks,
    blocks: blocks.map(b => ({ id: b.id, appId: b.appId, appKey: b.app.key, weekStart: b.weekStart, kind: b.kind === "pencilled" ? "pencilled" : "planned", note: b.note, workItemId: b.workItemId, workTitle: b.workItem?.title ?? null, source: b.source })),
    closed: closed.map(c => ({ weekStart: c.weekStart, reason: c.reason })),
    notices: notices.map(toNoticeView),
  };
}

/** Put (or change) an app's block in a week: one block per app per week. */
export async function setBlock(appId: number, weekStart: string, patch: { kind?: BlockKind; note?: string | null; workItemId?: number | null }, by: DevActor): Promise<{ ok: true } | { error: string }> {
  if (patch.workItemId != null && !(await prisma.devWorkItem.findFirst({ where: { id: patch.workItemId, appId }, select: { id: true } }))) return { error: "That work item isn't on this app" };
  const before = await prisma.devScheduleBlock.findUnique({ where: { appId_weekStart: { appId, weekStart } } });
  await prisma.devScheduleBlock.upsert({
    where: { appId_weekStart: { appId, weekStart } },
    create: { appId, weekStart, kind: patch.kind ?? "planned", note: patch.note ?? null, workItemId: patch.workItemId ?? null, source: by.source ?? "hub", createdBy: by.id },
    update: patch,
  });
  const kind = patch.kind ?? before?.kind ?? "planned";
  await log(appId, by, "schedule", `Dev schedule: ${before ? "changed" : kind === "pencilled" ? "pencilled in" : "planned"} the week of ${dayText(weekStart)}${before && patch.kind && patch.kind !== before.kind ? ` (now ${patch.kind})` : ""}`);
  return { ok: true };
}

export async function clearBlock(appId: number, weekStart: string, by: DevActor): Promise<boolean> {
  const n = await prisma.devScheduleBlock.deleteMany({ where: { appId, weekStart } });
  if (n.count) await log(appId, by, "schedule", `Dev schedule: cleared the week of ${dayText(weekStart)}`);
  return n.count > 0;
}

/** Move a block to another week (and/or app): refused if that cell already has one. */
export async function moveBlock(id: number, to: { appId: number; weekStart: string }, by: DevActor): Promise<{ ok: true } | { error: string } | null> {
  const b = await prisma.devScheduleBlock.findUnique({ where: { id } });
  if (!b) return null;
  if (b.appId === to.appId && b.weekStart === to.weekStart) return { ok: true };
  if (await prisma.devScheduleBlock.findUnique({ where: { appId_weekStart: to } })) return { error: "That week already has a block for that app" };
  await prisma.devScheduleBlock.update({ where: { id }, data: { appId: to.appId, weekStart: to.weekStart, ...(to.appId !== b.appId ? { workItemId: null } : {}) } });
  await log(to.appId, by, "schedule", `Dev schedule: moved from the week of ${dayText(b.weekStart)} to ${dayText(to.weekStart)}`);
  return { ok: true };
}

export async function setClosedWeek(weekStart: string, closed: boolean, reason: string | null, by: DevActor) {
  if (closed) await prisma.devClosedWeek.upsert({ where: { weekStart }, create: { weekStart, reason, createdBy: by.id }, update: { reason } });
  else await prisma.devClosedWeek.deleteMany({ where: { weekStart } });
  await log(null, by, "schedule", `Dev schedule: week of ${dayText(weekStart)} ${closed ? `closed${reason ? ` (${reason})` : ""}` : "opened again"}`);
}

/** This week's focus (planned blocks) and the next PSG Hub freeze: for the All apps band. */
export async function devFocus(today: string = londonToday()) {
  const monday = mondayOf(today);
  const [blocks, closed, freeze] = await Promise.all([
    prisma.devScheduleBlock.findMany({ where: { weekStart: monday }, include: { app: { select: { key: true, name: true } } }, orderBy: { id: "asc" } }),
    prisma.devClosedWeek.findUnique({ where: { weekStart: monday } }),
    prisma.hubNotice.findFirst({ where: { cancelledAt: null, freeze: true, endsOn: { gte: today } }, orderBy: { startsOn: "asc" } }),
  ]);
  return {
    closed: closed ? { reason: closed.reason } : null,
    focus: [...blocks].sort((a, b) => (a.kind === "pencilled" ? 1 : 0) - (b.kind === "pencilled" ? 1 : 0)).map(b => ({ key: b.app.key, name: b.app.name, pencilled: b.kind === "pencilled", note: b.note })),
    freeze: freeze ? toNoticeView(freeze) : null,
  };
}

// Hub notices
export async function listNotices(): Promise<NoticeView[]> {
  return (await prisma.hubNotice.findMany({ orderBy: [{ startsOn: "desc" }, { id: "desc" }], take: 50 })).map(toNoticeView);
}
/** The notice showing today (the most recently started, if two overlap). Never throws: the band just doesn't show. */
export async function noticeToday(today: string = londonToday()): Promise<NoticeView | null> {
  const n = await prisma.hubNotice.findFirst({ where: { cancelledAt: null, startsOn: { lte: today }, endsOn: { gte: today } }, orderBy: [{ startsOn: "desc" }, { id: "desc" }] }).catch(() => null);
  return n ? toNoticeView(n) : null;
}
const PSG_HUB = () => prisma.devApp.findUnique({ where: { key: "psg-hub" }, select: { id: true } });
export async function saveNotice(id: number | null, patch: NoticePatch, by: DevActor): Promise<NoticeView | { error: string } | null> {
  const before = id ? await prisma.hubNotice.findUnique({ where: { id } }) : null;
  if (id && !before) return null;
  const startsOn = patch.startsOn ?? before?.startsOn, endsOn = patch.endsOn ?? before?.endsOn;
  if (startsOn && endsOn && endsOn < startsOn) return { error: "The notice can't end before it starts" };
  // Changing the dates of one already posted to Teams posts it again from its (new) start
  const redo = before?.teamsPostedAt && ((patch.startsOn && patch.startsOn !== before.startsOn) || (patch.endsOn && patch.endsOn !== before.endsOn));
  const row = before
    ? await prisma.hubNotice.update({ where: { id: before.id }, data: { ...patch, ...(redo ? { teamsPostedAt: null } : {}) } })
    : await prisma.hubNotice.create({ data: { title: patch.title!, startsOn: patch.startsOn!, endsOn: patch.endsOn!, reason: patch.reason ?? null, emergencies: patch.emergencies ?? DEFAULT_EMERGENCIES.join("\n"), freeze: patch.freeze ?? true, postTeams: patch.postTeams ?? true, createdBy: by.id } });
  const hub = await PSG_HUB();
  await log(hub?.id ?? null, by, "notice", `Hub notice: ${before ? "changed" : "set up"} "${row.title}", ${rangeText(row.startsOn, row.endsOn)}`);
  await postDueNotices().catch(() => 0);
  return toNoticeView(row);
}
export async function cancelNotice(id: number, by: DevActor): Promise<boolean> {
  const n = await prisma.hubNotice.findUnique({ where: { id } });
  if (!n || n.cancelledAt) return false;
  await prisma.hubNotice.update({ where: { id }, data: { cancelledAt: new Date() } });
  const hub = await PSG_HUB();
  await log(hub?.id ?? null, by, "notice", `Hub notice: took down "${n.title}"`);
  return true;
}
/** Post notices whose start date has come to the Teams channels, once each (the hourly job and every save call this). */
export async function postDueNotices(today: string = londonToday()): Promise<number> {
  // Only the live Hub posts: locally and in tests nothing goes to Teams (and nothing is marked as posted)
  if (process.env.NODE_ENV !== "production") return 0;
  const due = await prisma.hubNotice.findMany({ where: { cancelledAt: null, postTeams: true, teamsPostedAt: null, startsOn: { lte: today }, endsOn: { gte: today } } });
  let posted = 0;
  for (const n of due) {
    // Claim it first, so two servers or two ticks never post it twice
    const claimed = await prisma.hubNotice.updateMany({ where: { id: n.id, teamsPostedAt: null }, data: { teamsPostedAt: new Date() } });
    if (!claimed.count) continue;
    const { title, body } = noticeTeamsText(toNoticeView(n));
    const { postToChannels } = await import("@/lib/teams");
    await postToChannels([{ kind: "hub_notice", title, body, link: "/helpdesk" }]).catch(e => console.error("[hub notice] teams", e instanceof Error ? e.message : e));
    posted++;
  }
  return posted;
}

// ── Stage 5: bugs, feedback, support and releases ─────────────────────────────────────────────────────────
const REPORT_INCLUDE = { app: { select: { key: true, name: true } }, roadmapItem: { select: { title: true } }, release: { select: { version: true } } } as const;
type ReportRow = Awaited<ReturnType<typeof prisma.devReport.findFirstOrThrow<{ include: typeof REPORT_INCLUDE }>>>;
const toReportView = (r: ReportRow): ReportView => ({
  id: r.id, appId: r.appId, appKey: r.app?.key ?? null, appName: r.app?.name ?? null, kind: (["bug", "feedback", "support"].includes(r.kind) ? r.kind : "bug") as ReportKind,
  status: (["new", "open", "fixed", "closed"].includes(r.status) ? r.status : "new") as ReportView["status"], urgent: r.urgent, title: r.title, body: r.body,
  fromName: r.fromName, fromEmail: r.fromEmail, source: r.source, pageUrl: r.pageUrl, roadmapItemId: r.roadmapItemId, roadmapTitle: r.roadmapItem?.title ?? null,
  releaseId: r.releaseId, releaseVersion: r.release?.version ?? null, note: r.note, resolvedAt: r.resolvedAt?.toISOString() ?? null, createdAt: r.createdAt.toISOString(),
});

/** An app's reports (or, with appId null, the emails the Hub couldn't match to an app). Open first, newest first. */
export async function reportsFor(appId: number | null, opts: { openOnly?: boolean } = {}): Promise<ReportView[]> {
  const rows = await prisma.devReport.findMany({ where: { appId, ...(opts.openOnly ? { status: { in: ["new", "open"] } } : {}) }, include: REPORT_INCLUDE, orderBy: [{ createdAt: "desc" }], take: 300 });
  return rows.map(toReportView).sort((a, b) => Number(reportOpen(b.status)) - Number(reportOpen(a.status)) || Number(b.urgent) - Number(a.urgent));
}
/** Every open report across the apps, urgent first, plus the To sort pile. */
export async function openReports(): Promise<ReportView[]> {
  const rows = await prisma.devReport.findMany({ where: { status: { in: ["new", "open"] } }, include: REPORT_INCLUDE, orderBy: [{ urgent: "desc" }, { createdAt: "desc" }], take: 500 });
  return rows.map(toReportView);
}
/** Open reports per app (and urgent ones), for the app cards, the Overview and the menu. */
export async function reportCounts(): Promise<{ byApp: Record<number, { open: number; urgent: number }>; toSort: number; open: number }> {
  const rows = await prisma.devReport.groupBy({ by: ["appId", "urgent"], where: { status: { in: ["new", "open"] } }, _count: true });
  const byApp: Record<number, { open: number; urgent: number }> = {};
  let toSort = 0, open = 0;
  for (const r of rows) {
    open += r._count;
    if (r.appId == null) { toSort += r._count; continue; }
    const o = (byApp[r.appId] ??= { open: 0, urgent: 0 });
    o.open += r._count; if (r.urgent) o.urgent += r._count;
  }
  return { byApp, toSort, open };
}

async function checkReportLinks(appId: number | null, patch: ReportPatch): Promise<string | null> {
  if (patch.appId != null && !(await prisma.devApp.findUnique({ where: { id: patch.appId }, select: { id: true } }))) return "Unknown app";
  const app = patch.appId !== undefined ? patch.appId : appId;
  if (patch.releaseId != null && !(await prisma.devRelease.findFirst({ where: { id: patch.releaseId, appId: app ?? -1 }, select: { id: true } }))) return "That release isn't this app's";
  return null;
}

export async function addReport(appId: number | null, patch: ReportPatch, by: DevActor & { source?: string }, extra: { source?: string; emailMessageId?: string } = {}): Promise<ReportView | { error: string }> {
  const bad = await checkReportLinks(appId, patch);
  if (bad) return { error: bad };
  const row = await prisma.devReport.create({
    data: { ...patch, appId: patch.appId !== undefined ? patch.appId : appId, title: patch.title!, kind: patch.kind ?? "bug", status: patch.status ?? "new", source: extra.source ?? by.source ?? "hub", emailMessageId: extra.emailMessageId ?? null, createdBy: by.id || null },
    include: REPORT_INCLUDE,
  });
  if (row.appId) await log(row.appId, by, "report", `${reportKindLabel(row.kind)}: "${row.title}" added${extra.source === "pasted" ? " from an email" : ""}`);
  return toReportView(row);
}

export async function updateReport(id: number, patch: ReportPatch, by: DevActor, onlyApp?: number | null): Promise<ReportView | { error: string } | null> {
  const before = await prisma.devReport.findUnique({ where: { id } });
  if (!before || (onlyApp !== undefined && before.appId !== onlyApp)) return null;
  const bad = await checkReportLinks(before.appId, patch);
  if (bad) return { error: bad };
  const status = patch.status ?? before.status;
  const data: Record<string, unknown> = { ...patch };
  if (patch.status && patch.status !== before.status) data.resolvedAt = reportOpen(patch.status) ? null : new Date();
  // A support email turned into a bug is now being dealt with
  if (patch.kind === "bug" && before.kind === "support" && !patch.status && before.status === "new") data.status = "open";
  if (patch.releaseId && !patch.status && reportOpen(status)) { data.status = "fixed"; data.resolvedAt = new Date(); }
  const row = await prisma.devReport.update({ where: { id }, data, include: REPORT_INCLUDE });
  const bits: string[] = [];
  if (patch.kind && patch.kind !== before.kind) bits.push(before.kind === "support" && patch.kind === "bug" ? "support email made a bug" : `now ${reportKindLabel(patch.kind).toLowerCase()}`);
  if (row.status !== before.status) bits.push(reportStatusLabel(row.status).toLowerCase());
  if (patch.urgent !== undefined && patch.urgent !== before.urgent) bits.push(patch.urgent ? "marked urgent" : "no longer urgent");
  if (patch.appId !== undefined && patch.appId !== before.appId) bits.push("filed under this app");
  if (row.releaseId && row.releaseId !== before.releaseId) bits.push(`fixed in ${row.release?.version}`);
  if (row.appId) await log(row.appId, by, "report", `${reportKindLabel(row.kind)} "${row.title}": ${bits.join(", ") || "changed"}`);
  return toReportView(row);
}

/** "To roadmap": make a roadmap item from the report (in Later unless said) and link them. */
export async function reportToRoadmap(id: number, column: RoadColumn, by: DevActor, onlyApp?: number): Promise<ReportView | { error: string } | null> {
  const r = await prisma.devReport.findUnique({ where: { id } });
  if (!r || (onlyApp !== undefined && r.appId !== onlyApp)) return null;
  if (!r.appId) return { error: "File it under an app first" };
  if (r.roadmapItemId) return { error: "It's already on the roadmap" };
  const item = await addRoadmapItem(r.appId, { title: r.title.slice(0, 120), column, note: r.body ? r.body.slice(0, 600) : null, label: r.kind === "bug" ? "Bug" : "Feedback" }, by);
  const row = await prisma.devReport.update({ where: { id }, data: { roadmapItemId: item.id, ...(r.status === "new" ? { status: "open" } : {}) }, include: REPORT_INCLUDE });
  return toReportView(row);
}

export async function deleteReport(id: number, by: DevActor, onlyApp?: number | null): Promise<boolean> {
  const r = await prisma.devReport.findUnique({ where: { id } });
  if (!r || (onlyApp !== undefined && r.appId !== onlyApp)) return false;
  await prisma.devReport.delete({ where: { id } });
  if (r.appId) await log(r.appId, by, "report", `${reportKindLabel(r.kind)}: removed "${r.title}"`);
  return true;
}

/** Tell the people who manage the apps about a report that came in from outside (form or mailbox). */
async function tellAboutReport(r: ReportView) {
  const { appsViewers, appsHome } = await import("@/lib/appsAlerts");
  const { deliver } = await import("@/lib/notifyPrefs");
  const { canManageApps } = await import("@/lib/permissions");
  const ids = new Set((await prisma.user.findMany({ where: { id: { in: (await appsViewers()).map(p => p.id) } }, select: { id: true, role: true, permissions: true } })).filter(u => canManageApps(u.role, u.permissions)).map(u => u.id));
  if (!ids.size) return;
  const home = await appsHome();
  const link = r.appKey ? `${home}/apps/app/${r.appKey}?tab=releases&report=${r.id}` : `${home}/apps/reports`;
  const what = r.kind === "support" ? "Support email" : r.kind === "bug" ? (r.urgent ? "Urgent bug" : "Bug report") : "Feedback";
  await deliver([...ids].map(userId => ({ userId, kind: "app_report" as const, title: `${r.appName ?? "To sort"}: ${what}: ${r.title}`.slice(0, 200), body: r.fromEmail ? `From ${r.fromName ? `${r.fromName} (${r.fromEmail})` : r.fromEmail}` : null, link })));
}

/** From an app's public report form. Never throws for the sender. */
export async function submitPublicReport(appKey: string, rep: { kind: ReportKind; title: string; body: string; fromName: string | null; fromEmail: string | null; pageUrl: string | null; urgent: boolean }): Promise<boolean> {
  const app = await prisma.devApp.findUnique({ where: { key: appKey }, select: { id: true } });
  if (!app) return false;
  const r = await addReport(app.id, { ...rep }, { id: 0, name: rep.fromName ?? "Report form" }, { source: "form" });
  if (!("error" in r)) await tellAboutReport(r).catch(e => console.error("[app report] notify", e instanceof Error ? e.message : e));
  return !("error" in r);
}

/** An email pasted in by hand: filed under the app (or the one its addresses point to) as a support message. */
export async function addPastedEmail(appId: number | null, e: { title: string; body: string; fromName: string | null; fromEmail: string | null; to: string[] }, by: DevActor): Promise<ReportView | { error: string }> {
  let app = appId;
  if (app == null) app = matchApp((await listDevApps()), e.to, e.body)?.id ?? null;
  return addReport(app, { title: e.title, body: e.body, fromName: e.fromName, fromEmail: e.fromEmail, kind: "support" }, by, { source: "pasted" });
}

// The shared support mailbox: each app's support address forwards here (APPS_SUPPORT_MAILBOX). Read every five
// minutes on the live Hub: each unread email becomes a support message on the app it was for, then is marked read.
type MailMsg = { id: string; subject?: string; from?: { emailAddress?: { address?: string; name?: string } }; toRecipients?: { emailAddress?: { address?: string } }[]; ccRecipients?: { emailAddress?: { address?: string } }[]; body?: { content?: string }; bodyPreview?: string };
export async function readSupportMailbox(): Promise<{ off: true } | { read: number; added: number; error?: string }> {
  const box = (process.env.APPS_SUPPORT_MAILBOX ?? "").trim();
  if (!box || process.env.NODE_ENV !== "production") return { off: true };
  const { graphAppToken, mailConfigured } = await import("@/lib/mail");
  if (!mailConfigured()) return { off: true };
  const out: { read: number; added: number; error?: string } = { read: 0, added: 0 };
  try {
    const G = "https://graph.microsoft.com/v1.0", u = encodeURIComponent(box);
    const head = { Authorization: `Bearer ${await graphAppToken()}`, "Content-Type": "application/json", Prefer: 'outlook.body-content-type="text"' };
    const res = await fetch(`${G}/users/${u}/mailFolders/inbox/messages?$filter=isRead eq false&$top=25&$select=id,subject,from,toRecipients,ccRecipients,body,bodyPreview`, { headers: head, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`Microsoft 365 said ${res.status}`);
    const list = ((await res.json()) as { value?: MailMsg[] }).value ?? [];
    const apps = await listDevApps();
    for (const m of list) {
      out.read++;
      if (!(await prisma.devReport.findUnique({ where: { emailMessageId: m.id }, select: { id: true } }))) {
        const fromEmail = m.from?.emailAddress?.address?.toLowerCase() ?? null;
        if (fromEmail !== box.toLowerCase()) {
          const to = [...(m.toRecipients ?? []), ...(m.ccRecipients ?? [])].map(r => r.emailAddress?.address ?? "").filter(Boolean);
          const body = (m.body?.content ?? m.bodyPreview ?? "").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 20_000);
          const app = matchApp(apps, to, body);
          const title = (m.subject ?? "").replace(/^(re|fw|fwd):\s*/i, "").trim().slice(0, 160) || "Support email";
          const r = await addReport(app?.id ?? null, { title, body: body || null, fromName: m.from?.emailAddress?.name?.slice(0, 120) ?? null, fromEmail, kind: "support" }, { id: 0, name: "Support mailbox" }, { source: "email", emailMessageId: m.id });
          if (!("error" in r)) { out.added++; await tellAboutReport(r).catch(() => {}); }
        }
      }
      await fetch(`${G}/users/${u}/messages/${m.id}`, { method: "PATCH", headers: head, body: JSON.stringify({ isRead: true }), signal: AbortSignal.timeout(15_000) });
    }
  } catch (e) {
    out.error = e instanceof Error ? e.message : String(e);
  }
  return out;
}

// Releases
export async function releasesFor(appId: number): Promise<ReleaseView[]> {
  const rows = await prisma.devRelease.findMany({ where: { appId }, include: { fixes: { select: { id: true, title: true } } }, orderBy: [{ releasedOn: "desc" }, { id: "desc" }] });
  return rows.map(r => ({ id: r.id, appId: r.appId, version: r.version, releasedOn: r.releasedOn, notes: r.notes.split("\n").filter(Boolean), releaseNoteId: r.releaseNoteId, fixes: r.fixes }));
}
/** Add a release; ticked reports become Fixed in it. A PSG Hub release can also post a What's new note. */
export async function addRelease(appId: number, patch: ReleasePatch, opts: { fixes?: number[]; whatsNew?: boolean }, by: DevActor): Promise<ReleaseView | { error: string }> {
  const app = await prisma.devApp.findUnique({ where: { id: appId }, select: { key: true, name: true } });
  if (!app) return { error: "No such app" };
  const rel = await prisma.devRelease.create({ data: { appId, version: patch.version!, releasedOn: patch.releasedOn!, notes: patch.notes!, createdBy: by.id } });
  const fixes = (opts.fixes ?? []).filter(n => Number.isInteger(n)).slice(0, 100);
  if (fixes.length) await prisma.devReport.updateMany({ where: { id: { in: fixes }, appId }, data: { releaseId: rel.id, status: "fixed", resolvedAt: new Date() } });
  if (opts.whatsNew && app.key === "psg-hub") {
    const wn = releaseWhatsNew(app, { version: rel.version, notes: rel.notes.split("\n") });
    const note = await prisma.releaseNote.create({ data: { key: `app-release-${rel.id}`, title: wn.title, summary: wn.summary, area: "hub", access: "everyone", published: true, shippedAt: new Date(`${rel.releasedOn}T12:00:00Z`) } });
    await prisma.devRelease.update({ where: { id: rel.id }, data: { releaseNoteId: note.id } });
  }
  await log(appId, by, "release", `Release ${rel.version} (${dayText(rel.releasedOn, true)})${fixes.length ? `: ${fixes.length} fixed` : ""}${opts.whatsNew && app.key === "psg-hub" ? "; posted to What's new" : ""}`);
  return (await releasesFor(appId)).find(r => r.id === rel.id)!;
}
export async function updateRelease(appId: number, id: number, patch: ReleasePatch, by: DevActor): Promise<ReleaseView | null> {
  const before = await prisma.devRelease.findFirst({ where: { id, appId } });
  if (!before) return null;
  const rel = await prisma.devRelease.update({ where: { id }, data: patch });
  // Keep its What's new note in step
  if (rel.releaseNoteId) {
    const app = await prisma.devApp.findUnique({ where: { id: appId }, select: { name: true } });
    const wn = releaseWhatsNew({ name: app?.name ?? "" }, { version: rel.version, notes: rel.notes.split("\n") });
    await prisma.releaseNote.updateMany({ where: { id: rel.releaseNoteId }, data: { title: wn.title, summary: wn.summary, shippedAt: new Date(`${rel.releasedOn}T12:00:00Z`) } });
  }
  await log(appId, by, "release", `Release ${rel.version}: changed`);
  return (await releasesFor(appId)).find(r => r.id === id) ?? null;
}
export async function deleteRelease(appId: number, id: number, by: DevActor): Promise<boolean> {
  const rel = await prisma.devRelease.findFirst({ where: { id, appId } });
  if (!rel) return false;
  // Its fixes go back to open; its What's new note is taken down (unpublished, not deleted)
  await prisma.devReport.updateMany({ where: { releaseId: id }, data: { releaseId: null, status: "open", resolvedAt: null } });
  if (rel.releaseNoteId) await prisma.releaseNote.updateMany({ where: { id: rel.releaseNoteId }, data: { published: false } });
  await prisma.devRelease.delete({ where: { id } });
  await log(appId, by, "release", `Release ${rel.version}: removed`);
  return true;
}

// ── Stage 6: launch and money ──────────────────────────────────────────────────────────────────────────────
const toLaunchView = (r: { id: number; title: string; note: string | null; done: boolean; doneAt: Date | null; doneBy: string | null; sortOrder: number }): LaunchItemView =>
  ({ ...r, doneAt: r.doneAt?.toISOString() ?? null });

/** The app's launch checklist. The standard list is put in the first time it's opened (once: removing every item
 *  doesn't bring them back). */
export async function launchFor(appId: number): Promise<LaunchItemView[]> {
  const key = `devapps.launchSeeded.${appId}`;
  if (!(await prisma.setting.findUnique({ where: { key } }))) {
    const made = await prisma.setting.create({ data: { key, value: new Date().toISOString() } }).catch(() => null);
    if (made && !(await prisma.devLaunchItem.count({ where: { appId } })))
      await prisma.devLaunchItem.createMany({ data: LAUNCH_CHECKLIST.map((title, i) => ({ appId, title, sortOrder: (i + 1) * 10 })) });
  }
  return (await prisma.devLaunchItem.findMany({ where: { appId }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] })).map(toLaunchView);
}

/** Launch progress for every app that has a checklist (for the All apps board and Overview). */
export async function launchCounts(): Promise<Record<number, { done: number; total: number }>> {
  const rows = await prisma.devLaunchItem.groupBy({ by: ["appId", "done"], _count: { _all: true } });
  const out: Record<number, { done: number; total: number }> = {};
  for (const r of rows) { const o = (out[r.appId] ??= { done: 0, total: 0 }); o.total += r._count._all; if (r.done) o.done += r._count._all; }
  return out;
}

export async function addLaunchItem(appId: number, patch: LaunchPatch, by: DevActor): Promise<LaunchItemView> {
  const last = await prisma.devLaunchItem.findFirst({ where: { appId }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  const r = await prisma.devLaunchItem.create({ data: { appId, title: patch.title!, note: patch.note ?? null, sortOrder: (last?.sortOrder ?? 0) + 10, ...(patch.done ? { done: true, doneAt: new Date(), doneBy: by.name } : {}) } });
  await log(appId, by, "launch", `Launch checklist: added "${r.title}"`);
  return toLaunchView(r);
}

export async function updateLaunchItem(appId: number, id: number, patch: LaunchPatch, by: DevActor): Promise<LaunchItemView | null> {
  const before = await prisma.devLaunchItem.findFirst({ where: { id, appId } });
  if (!before) return null;
  const ticking = patch.done !== undefined && patch.done !== before.done;
  const r = await prisma.devLaunchItem.update({ where: { id }, data: { ...patch, ...(ticking ? (patch.done ? { doneAt: new Date(), doneBy: by.name } : { doneAt: null, doneBy: null }) : {}) } });
  if (ticking) await log(appId, by, "launch", `Launch checklist: "${r.title}" ${r.done ? "done" : "not done"}`);
  return toLaunchView(r);
}

export async function deleteLaunchItem(appId: number, id: number, by: DevActor): Promise<boolean> {
  const r = await prisma.devLaunchItem.findFirst({ where: { id, appId } });
  if (!r) return false;
  await prisma.devLaunchItem.delete({ where: { id } });
  await log(appId, by, "launch", `Launch checklist: removed "${r.title}"`);
  return true;
}

const SW_SELECT = { id: true, name: true, vendor: true, status: true, period: true, cost: true } as const;

/** Every app's subscriptions from Software & subscriptions, each with its share, plus each app's monthly total. */
export async function appCosts(appIds?: number[]): Promise<Map<number, { lines: CostLineView[]; monthly: number; missing: number }>> {
  const links = await prisma.devAppCost.findMany({ orderBy: { id: "asc" } });
  const sws = new Map((await prisma.software.findMany({ where: { id: { in: [...new Set(links.map(l => l.softwareId))] } }, select: SW_SELECT })).map(s => [s.id, s]));
  const linkedApps = new Map<number, number>();
  for (const l of links) if (sws.has(l.softwareId)) linkedApps.set(l.softwareId, (linkedApps.get(l.softwareId) ?? 0) + 1);
  const out = new Map<number, { lines: CostLineView[]; monthly: number; missing: number }>();
  for (const l of links) {
    if (appIds && !appIds.includes(l.appId)) continue;
    const sw = sws.get(l.softwareId);
    if (!sw) continue; // the subscription was removed from the register
    const o = out.get(l.appId) ?? { lines: [], monthly: 0, missing: 0 };
    o.lines.push(costLine(l, sw, linkedApps.get(l.softwareId) ?? 1));
    out.set(l.appId, o);
  }
  for (const o of out.values()) { o.lines.sort((a, b) => (b.appMonthly ?? -1) - (a.appMonthly ?? -1) || a.name.localeCompare(b.name)); o.monthly = costTotal(o.lines); o.missing = costsMissing(o.lines); }
  return out;
}
export async function costsFor(appId: number) {
  return (await appCosts([appId])).get(appId) ?? { lines: [], monthly: 0, missing: 0 };
}

/** The subscriptions an app can be linked to (not cancelled ones). */
export async function softwareChoices() {
  return prisma.software.findMany({ where: { status: { not: "cancelled" } }, select: SW_SELECT, orderBy: { name: "asc" } });
}

export async function linkCost(appId: number, softwareId: number, sharePct: number | null, by: DevActor): Promise<{ ok: true } | { error: string }> {
  const sw = await prisma.software.findUnique({ where: { id: softwareId }, select: { name: true } });
  if (!sw) return { error: "That subscription isn't in Software & subscriptions" };
  if (await prisma.devAppCost.findUnique({ where: { appId_softwareId: { appId, softwareId } } })) return { error: `${sw.name} is already on this app` };
  await prisma.devAppCost.create({ data: { appId, softwareId, sharePct } });
  await log(appId, by, "cost", `Cost added: ${sw.name}${sharePct != null ? ` (${sharePct}% share)` : ""}`);
  return { ok: true };
}

export async function setCostShare(appId: number, linkId: number, sharePct: number | null, by: DevActor): Promise<boolean> {
  const l = await prisma.devAppCost.findFirst({ where: { id: linkId, appId } });
  if (!l) return false;
  await prisma.devAppCost.update({ where: { id: linkId }, data: { sharePct } });
  const sw = await prisma.software.findUnique({ where: { id: l.softwareId }, select: { name: true } });
  await log(appId, by, "cost", `${sw?.name ?? "Subscription"} share: ${sharePct == null ? "split equally" : `${sharePct}%`}`);
  return true;
}

export async function unlinkCost(appId: number, linkId: number, by: DevActor): Promise<boolean> {
  const l = await prisma.devAppCost.findFirst({ where: { id: linkId, appId } });
  if (!l) return false;
  await prisma.devAppCost.delete({ where: { id: linkId } });
  const sw = await prisma.software.findUnique({ where: { id: l.softwareId }, select: { name: true } });
  await log(appId, by, "cost", `Cost removed: ${sw?.name ?? "a subscription"}`);
  return true;
}

/** The app's domains with where they're registered and when they renew. */
export async function domainsFor(appId: number, names: string[]): Promise<DomainView[]> {
  const rows = await prisma.devDomain.findMany({ where: { appId }, orderBy: { name: "asc" } });
  return mergeDomains(names, rows.map(r => ({ id: r.id, name: r.name, registrar: r.registrar, renewsOn: r.renewsOn, autoRenew: r.autoRenew, note: r.note })));
}

/** Add or change a domain. It also goes on the app's domain list (used to match support emails). */
export async function saveDomain(appId: number, patch: DomainPatch, by: DevActor): Promise<DomainView | { error: string }> {
  const other = await prisma.devDomain.findUnique({ where: { name: patch.name } });
  if (other && other.appId !== appId) return { error: `${patch.name} is already on another app` };
  const app = await prisma.devApp.findUnique({ where: { id: appId }, select: { domains: true } });
  if (!app) return { error: "No such app" };
  const r = await prisma.devDomain.upsert({ where: { name: patch.name }, create: { appId, ...patch }, update: patch });
  let names: string[] = [];
  try { names = JSON.parse(app.domains); } catch { /* none */ }
  if (!names.includes(patch.name)) await prisma.devApp.update({ where: { id: appId }, data: { domains: JSON.stringify([...names, patch.name].slice(0, 12)) } });
  await log(appId, by, "domain", `Domain ${other ? "changed" : "added"}: ${patch.name}${patch.renewsOn ? `, renews ${dayText(patch.renewsOn, true)}` : ""}`);
  return { id: r.id, name: r.name, registrar: r.registrar, renewsOn: r.renewsOn, autoRenew: r.autoRenew, note: r.note };
}

export async function deleteDomain(appId: number, name: string, by: DevActor): Promise<boolean> {
  const app = await prisma.devApp.findUnique({ where: { id: appId }, select: { domains: true } });
  if (!app) return false;
  let names: string[] = [];
  try { names = JSON.parse(app.domains); } catch { /* none */ }
  const row = await prisma.devDomain.findFirst({ where: { appId, name } });
  if (!row && !names.includes(name)) return false;
  if (row) await prisma.devDomain.delete({ where: { id: row.id } });
  if (names.includes(name)) await prisma.devApp.update({ where: { id: appId }, data: { domains: JSON.stringify(names.filter(n => n !== name)) } });
  await log(appId, by, "domain", `Domain removed: ${name}`);
  return true;
}

/** The app's revenue: from its live feed (the money it takes through Square) where it has one, otherwise the
 *  monthly figure typed in from Sage. Amounts in pounds. */
export async function revenueFor(app: DevAppView): Promise<AppRevenueView> {
  if (app.feedKey) {
    const { feedDefFor, isBuilding } = await import("@/lib/appsFeedCore");
    const def = feedDefFor(app.feedKey);
    if (def && !isBuilding(def)) {
      const { appResult } = await import("@/lib/appsFeed");
      const r = await appResult(def);
      if (r.ok) return { source: "feed", recurring: r.data.money.recurringPence == null ? null : r.data.money.recurringPence / 100, months: r.data.money.months.slice(-3).map(m => ({ month: m.month, paid: m.paidPence / 100, billed: m.billedPence / 100 })), note: r.data.money.note ?? null };
      if (app.revenueSage == null) return { source: "feed-off", reason: r.reason };
    }
  }
  return app.revenueSage != null ? { source: "sage", monthly: app.revenueSage, month: app.revenueSageMonth } : { source: "none" };
}

// ── Numbers and dev recharge (stage 7, 15 Dec 2026) ─────────────────────────────────────────────────────────

/** An app's Numbers tab: its typed numbers for the last 12 months, its live feed's customers (if it has a feed),
 *  the weeks spent on it from the dev schedule, and its build weeks charged through Inter-company charges. */
export async function numbersFor(app: DevAppView, opts: { live?: boolean } = {}): Promise<import("@/lib/devAppsCore").NumbersView> {
  const { monthsAround, weeksSpent, rechargeNet } = await import("@/lib/devAppsCore");
  const { CO_NAME, readPartner, weeksIn } = await import("@/lib/intercompanyCore");
  const today = londonToday();
  const thisMonth = today.slice(0, 7);
  const [rows, blocks, rules] = await Promise.all([
    prisma.devAppNumber.findMany({ where: { appId: app.id, month: { gte: monthsAround(thisMonth, 11, 0)[0] } }, orderBy: { month: "desc" } }),
    prisma.devScheduleBlock.findMany({ where: { appId: app.id }, select: { weekStart: true, kind: true } }),
    prisma.icRule.findMany({ where: { archived: false, kind: "dev", appKey: app.key }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
  ]);
  let live: import("@/lib/devAppsCore").LiveNumbers | null = null;
  if (opts.live !== false && app.feedKey) {
    const { feedDefFor, isBuilding } = await import("@/lib/appsFeedCore");
    const def = feedDefFor(app.feedKey);
    if (def && !isBuilding(def)) {
      const { appResult } = await import("@/lib/appsFeed");
      const r = await appResult(def);
      const { ON_SITE_KEY } = await import("@/lib/devAppsCore");
      live = r.ok ? { ok: true, ...r.data.customers, counts: r.data.counts.filter(c => c.key !== ON_SITE_KEY).map(c => ({ label: c.label, value: c.value })), onSite: r.data.counts.find(c => c.key === ON_SITE_KEY)?.value ?? null } : { ok: false, reason: r.reason };
    }
  }
  const plannedThisMonth = weeksIn(thisMonth, blocks.filter(b => b.kind === "planned").map(b => b.weekStart)).length;
  // PSG mailing list stage 2: the app's brand (linked on Rules and brand, else the one with its app key)
  const own = await prisma.devApp.findUnique({ where: { id: app.id }, select: { brandId: true } });
  const brand = await prisma.marketingBrand.findFirst({ where: { isApp: true, OR: [{ appKey: app.key }, ...(own?.brandId ? [{ id: own.brandId }] : [])] }, orderBy: { id: "asc" }, select: { id: true, name: true } });
  const mailingList = brand ? { brand: brand.name, ...(await (await import("@/lib/marketingEmail")).appListCounts(brand.id)) } : null;
  return {
    thisMonth, mailingList,
    rows: rows.map(r => ({ month: r.month, signups: r.signups, activeUsers: r.activeUsers, paying: r.paying, cancellations: r.cancellations, revenue: r.revenue, note: r.note })),
    live,
    weeks: weeksSpent(blocks, mondayOf(today), monthsAround(thisMonth, 5, 2)),
    recharge: rules.map(r => {
      const partner = readPartner(r.partner);
      return { ruleId: r.id, name: r.name, partner, company: CO_NAME[partner], rate: r.amount, vatRate: r.vatRate, month: thisMonth, weeks: plannedThisMonth, net: rechargeNet(plannedThisMonth, r.amount) };
    }),
  };
}

/** Saves a month's numbers for an app (one row per month; all empty removes it). */
export async function saveNumbers(appId: number, patch: import("@/lib/devAppsCore").NumberRowView, by: DevActor) {
  const { monthShort } = await import("@/lib/devAppsCore");
  const { month, ...data } = patch;
  const empty = Object.values(data).every(v => v == null);
  if (empty) await prisma.devAppNumber.deleteMany({ where: { appId, month } });
  else await prisma.devAppNumber.upsert({ where: { appId_month: { appId, month } }, create: { appId, month, ...data, updatedBy: by.id }, update: { ...data, updatedBy: by.id } });
  const parts = [data.signups != null && `${data.signups} sign-ups`, data.activeUsers != null && `${data.activeUsers} active`, data.paying != null && `${data.paying} paying`, data.cancellations != null && `${data.cancellations} cancelled`, data.revenue != null && `£${data.revenue.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} revenue`].filter(Boolean);
  await log(appId, by, "numbers", `Numbers for ${monthShort(month)} ${empty ? "cleared" : `saved: ${parts.join(", ")}`}`);
}
