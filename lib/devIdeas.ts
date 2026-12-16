// Apps development stage 10 (16 Dec 2026), server side: the ideas inbox (any PSG staff can send an idea; the Apps
// people score and decide) and the links between apps (editable; shown when planning work, so work on one app
// shows the apps it affects). Who may look or change is checked by the caller.
import { prisma } from "@/lib/prisma";
import type { DevActor } from "@/lib/devApps";
import { toWorkView, type DevGroup, type WorkItemView } from "@/lib/devAppsCore";
import { decisionLabel, ideaScore, keyFromName, sortIdeas, type AppLinkView, type IdeaDecision, type IdeaPatch, type IdeaView } from "@/lib/devIdeasCore";

const log = (appId: number | null, by: DevActor, action: string, detail: string) =>
  prisma.devAppLog.create({ data: { appId, userId: by.id, userName: by.name, source: by.source ?? "hub", action, detail: detail.slice(0, 1000) } });

// ── Links ────────────────────────────────────────────────────────────────────────────────────────────────
export async function allLinks(): Promise<AppLinkView[]> {
  const rows = await prisma.devAppLink.findMany({ include: { from: { select: { key: true } }, to: { select: { key: true } } }, orderBy: { id: "asc" } });
  return rows.map(r => ({ id: r.id, from: r.from.key, to: r.to.key, note: r.note }));
}

export async function addLink(fromKey: string, toKey: string, note: string | null, by: DevActor): Promise<AppLinkView | { error: string }> {
  if (fromKey === toKey) return { error: "An app can't feed itself" };
  const [from, to] = await Promise.all([prisma.devApp.findUnique({ where: { key: fromKey } }), prisma.devApp.findUnique({ where: { key: toKey } })]);
  if (!from || !to) return { error: "No such app" };
  if (await prisma.devAppLink.findUnique({ where: { fromAppId_toAppId: { fromAppId: from.id, toAppId: to.id } } })) return { error: `${from.name} already feeds ${to.name}` };
  const r = await prisma.devAppLink.create({ data: { fromAppId: from.id, toAppId: to.id, note } });
  await log(from.id, by, "links", `Link: ${from.name} → ${to.name}${note ? ` (${note})` : ""}`);
  return { id: r.id, from: fromKey, to: toKey, note };
}

/** Remove a link; only one touching the given app (the page it was removed from). */
export async function deleteLink(id: number, appId: number, by: DevActor): Promise<boolean> {
  const r = await prisma.devAppLink.findFirst({ where: { id, OR: [{ fromAppId: appId }, { toAppId: appId }] }, include: { from: { select: { name: true } }, to: { select: { name: true } } } });
  if (!r) return false;
  await prisma.devAppLink.delete({ where: { id } });
  await log(r.fromAppId, by, "links", `Link removed: ${r.from.name} → ${r.to.name}`);
  return true;
}

/** Work on other apps (not done) that is ticked as affecting this one. */
export async function workAffecting(key: string): Promise<(WorkItemView & { appKey: string; appName: string })[]> {
  const rows = await prisma.devWorkItem.findMany({
    where: { affects: { contains: `"${key}"` }, status: { not: "done" }, app: { key: { not: key } } },
    include: { roadmapItem: { select: { title: true } }, app: { select: { key: true, name: true } } },
    orderBy: [{ plannedWeek: { sort: "asc", nulls: "last" } }, { id: "asc" }], take: 50,
  });
  return rows.map(r => ({ ...toWorkView(r), appKey: r.app.key, appName: r.app.name })).filter(w => w.affects.includes(key));
}

// ── Ideas ────────────────────────────────────────────────────────────────────────────────────────────────
const IDEA_INCLUDE = { app: { select: { key: true, name: true } }, newApp: { select: { key: true, name: true } } } as const;
type IdeaRow = Awaited<ReturnType<typeof prisma.devIdea.findFirstOrThrow<{ include: typeof IDEA_INCLUDE }>>>;
const toIdea = (r: IdeaRow, viewer?: number): IdeaView => ({
  id: r.id, appKey: r.app?.key ?? null, appName: r.app?.name ?? null, title: r.title, detail: r.detail, fromName: r.fromName,
  ...(viewer !== undefined ? { mine: r.fromUserId === viewer } : {}),
  fit: r.fit, effort: r.effort, revenue: r.revenue, score: ideaScore(r),
  decision: (["new", "go", "parked", "no"].includes(r.decision) ? r.decision : "new") as IdeaDecision, decisionNote: r.decisionNote, decidedBy: r.decidedBy,
  decidedAt: r.decidedAt?.toISOString() ?? null, aiNote: viewer === undefined ? r.aiNote : null, roadmapItemId: r.roadmapItemId, newAppKey: r.newApp?.key ?? null, newAppName: r.newApp?.name ?? null, createdAt: r.createdAt.toISOString(),
});

export async function listIdeas(): Promise<IdeaView[]> {
  return sortIdeas((await prisma.devIdea.findMany({ include: IDEA_INCLUDE, orderBy: { createdAt: "desc" }, take: 500 })).map(r => toIdea(r)));
}
/** What a member of staff sees on the form: their own ideas and what happened to them. */
export async function myIdeas(userId: number): Promise<IdeaView[]> {
  return (await prisma.devIdea.findMany({ where: { fromUserId: userId }, include: IDEA_INCLUDE, orderBy: { createdAt: "desc" }, take: 50 }))
    .map(r => ({ ...toIdea(r, userId), fit: null, effort: null, revenue: null, score: null })); // scores stay with the Apps people
}

async function appIdOf(key: string | null | undefined): Promise<number | null | { error: string }> {
  if (!key) return null;
  const a = await prisma.devApp.findUnique({ where: { key }, select: { id: true } });
  return a ? a.id : { error: "No such app" };
}

/** Anyone on the staff: a new idea. The Apps people are told. Scores and decisions aren't taken from here. */
export async function addIdea(p: IdeaPatch, by: DevActor, opts: { scores?: boolean } = {}): Promise<IdeaView | { error: string }> {
  const appId = await appIdOf(p.appKey);
  if (appId && typeof appId === "object") return appId;
  const r = await prisma.devIdea.create({
    data: { title: p.title!, detail: p.detail ?? null, appId, fromUserId: by.id, fromName: by.name, ...(opts.scores ? { fit: p.fit ?? null, effort: p.effort ?? null, revenue: p.revenue ?? null } : {}) },
    include: IDEA_INCLUDE,
  });
  await log(r.appId, by, "ideas", `Idea: "${r.title}" sent in${r.app ? ` for ${r.app.name}` : " (new app)"}`);
  void tellAboutIdea(toIdea(r), by.id).catch(e => console.error("[app ideas]", e instanceof Error ? e.message : e));
  return toIdea(r);
}

async function tellAboutIdea(i: IdeaView, from: number) {
  const { appsViewers, appsHome } = await import("@/lib/appsAlerts");
  const { canManageApps } = await import("@/lib/permissions");
  const { deliver } = await import("@/lib/notifyPrefs");
  const ids = (await prisma.user.findMany({ where: { id: { in: (await appsViewers()).map(p => p.id) } }, select: { id: true, role: true, permissions: true } }))
    .filter(u => u.id !== from && canManageApps(u.role, u.permissions)).map(u => u.id);
  if (!ids.length) return;
  const link = `${await appsHome()}/apps/ideas?idea=${i.id}`;
  await deliver(ids.map(userId => ({ userId, kind: "app_idea" as const, title: `New app idea from ${i.fromName ?? "someone"}: ${i.title}`.slice(0, 200), body: i.appName ? `For ${i.appName}` : "A new app", link })));
}

export async function updateIdea(id: number, p: IdeaPatch, by: DevActor): Promise<IdeaView | { error: string } | null> {
  const old = await prisma.devIdea.findUnique({ where: { id } });
  if (!old) return null;
  const { appKey, ...rest } = p;
  const data: Record<string, unknown> = { ...rest };
  if (appKey !== undefined) { const a = await appIdOf(appKey); if (a && typeof a === "object") return a; data.appId = a; }
  const r = await prisma.devIdea.update({ where: { id }, data, include: IDEA_INCLUDE });
  const scored = ["fit", "effort", "revenue"].some(k => k in p);
  await log(r.appId, by, "ideas", `Idea: ${scored ? `scored "${r.title}" ${ideaScore(r) ?? "(part)"}/15` : `changed "${r.title}"`}`);
  return toIdea(r);
}

export async function deleteIdea(id: number, by: DevActor): Promise<boolean> {
  const old = await prisma.devIdea.findUnique({ where: { id } });
  if (!old) return false;
  await prisma.devIdea.delete({ where: { id } });
  await log(old.appId, by, "ideas", `Idea: removed "${old.title}"`);
  return true;
}

/** Go, park or not pursuing. Go on a feature puts it on the app's roadmap (Later); go on a new app adds the app
 *  under Ideas in its group. Either is done once: deciding Go again leaves what was made. */
export async function decideIdea(id: number, decision: IdeaDecision, opts: { note?: string | null; group?: DevGroup | null }, by: DevActor): Promise<IdeaView | { error: string } | null> {
  const old = await prisma.devIdea.findUnique({ where: { id }, include: IDEA_INCLUDE });
  if (!old) return null;
  const data: Record<string, unknown> = { decision, decidedBy: by.name, decidedAt: decision === "new" ? null : new Date(), ...(opts.note !== undefined ? { decisionNote: opts.note } : {}) };
  if (decision === "go" && old.appId && !old.roadmapItemId) {
    const last = await prisma.devRoadmapItem.findFirst({ where: { appId: old.appId, column: "later" }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
    const item = await prisma.devRoadmapItem.create({ data: { appId: old.appId, column: "later", title: old.title.slice(0, 140), note: old.detail?.slice(0, 2000) ?? null, label: "From an idea", sortOrder: (last?.sortOrder ?? 0) + 10, source: by.source ?? "hub", createdBy: by.id } });
    data.roadmapItemId = item.id;
    await log(old.appId, by, "roadmap", `Roadmap: added "${item.title}" to Later (from an idea)`);
  }
  if (decision === "go" && !old.appId && !old.newAppId) {
    if (!opts.group) return { error: "Pick which group the new app goes in" };
    let key = keyFromName(old.title);
    for (let n = 2; await prisma.devApp.findUnique({ where: { key } }); n++) key = `${keyFromName(old.title).slice(0, 36)}-${n}`;
    const last = await prisma.devApp.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
    const app = await prisma.devApp.create({ data: { key, name: old.title.slice(0, 80), group: opts.group, stage: "ideas", whatItDoes: old.detail?.slice(0, 2000) ?? null, sortOrder: (last?.sortOrder ?? 0) + 10, stageChangedAt: new Date() } });
    data.newAppId = app.id;
    await log(app.id, by, "app", `App added from an idea: ${app.name}`);
  }
  const r = await prisma.devIdea.update({ where: { id }, data, include: IDEA_INCLUDE });
  await log(r.appId ?? r.newAppId, by, "ideas", `Idea: "${r.title}" → ${decisionLabel(decision)}`);
  return toIdea(r);
}
