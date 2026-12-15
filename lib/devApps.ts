// Apps development (15 Dec 2026), server side: the apps from the database (the 17 starting apps are added the
// first time the list is empty, so an app deleted later never comes back), changing one with its history line.
// Who may look or change is checked by the caller (lib/appsFeed.ts: the Apps tick; changes need "Can act in the apps").
import { prisma } from "@/lib/prisma";
import { DEV_APPS_SEED, describeChange, toView, type DevAppPatch, type DevAppView } from "@/lib/devAppsCore";

let seeded = false;
/** Add the starting apps if there are none yet (once per server start; safe to call on every page). */
export async function ensureDevApps(): Promise<void> {
  if (seeded) return;
  if ((await prisma.devApp.count()) === 0) {
    for (const [i, s] of DEV_APPS_SEED.entries()) {
      const { domains, ...rest } = s;
      await prisma.devApp.upsert({
        where: { key: s.key }, update: {},
        create: { ...rest, domains: JSON.stringify(domains ?? []), sortOrder: (i + 1) * 10, stageChangedAt: new Date() } as Parameters<typeof prisma.devApp.create>[0]["data"],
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
