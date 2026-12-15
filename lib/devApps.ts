// Apps development (15 Dec 2026), server side: the apps from the database (the 17 starting apps are added the
// first time the list is empty, so an app deleted later never comes back), changing one with its history line.
// Who may look or change is checked by the caller (lib/appsFeed.ts: the Apps tick; changes need "Can act in the apps").
import { prisma } from "@/lib/prisma";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { DEV_APPS_SEED, WHITEBOARDS, columnLabel, describeChange, parseRoadmapImport, toRoadView, toView, type DevAppPatch, type DevAppView, type RoadColumn, type RoadmapPatch, type RoadmapImport, type RoadmapItemView, toWorkView, weeksTaken, workLabel, type WorkItemView, type WorkPatch, type WorkStatus, addDays, dayText, mondayOf, noticeTeamsText, rangeText, toNoticeView, weeksFrom, DEFAULT_EMERGENCIES, type BlockKind, type BlockView, type ClosedWeekView, type NoticePatch, type NoticeView } from "@/lib/devAppsCore";
import { londonToday } from "@/lib/today";

let seeded = false;
/** Add the starting apps if there are none yet (once per server start; safe to call on every page). */
export async function ensureDevApps(): Promise<void> {
  if (seeded) return;
  if ((await prisma.devApp.count()) === 0) {
    for (const [i, s] of DEV_APPS_SEED.entries()) {
      const { domains, ...rest } = s;
      await prisma.devApp.upsert({
        where: { key: s.key }, update: {},
        create: { ...rest, domains: JSON.stringify(domains ?? []), whiteboardUrl: WHITEBOARDS[s.key] ?? null, sortOrder: (i + 1) * 10, stageChangedAt: new Date() } as Parameters<typeof prisma.devApp.create>[0]["data"],
      });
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
const WORK_INCLUDE = { roadmapItem: { select: { title: true } } } as const;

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

export async function addWork(appId: number, patch: WorkPatch, by: DevActor): Promise<WorkItemView | { error: string }> {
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
