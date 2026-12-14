// Home tidy-ups (14 Dec 2026): a person's pinned (starred) and recently viewed productions, kept in their preferences
import { prisma } from "./prisma";
import { safeJson } from "./parse";
import { updatePrefs } from "./newLook";
import { idList, MAX_RECENT, MAX_STARRED, pushRecent } from "./myShowsCore";

export async function myShowIds(userId: number): Promise<{ starred: number[]; recent: number[] }> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { preferences: true } });
  const p = safeJson<Record<string, unknown>>(u?.preferences ?? null, {});
  return { starred: idList(p.starredProductions, MAX_STARRED), recent: idList(p.recentProductions, MAX_RECENT) };
}

/** A production page was opened: it goes to the front of the person's recently viewed list. */
export async function noteViewed(userId: number, productionId: number) {
  const { recent } = await myShowIds(userId);
  if (!pushRecent(recent, productionId)) return;
  await updatePrefs(userId, prefs => { prefs.recentProductions = pushRecent(idList(prefs.recentProductions, MAX_RECENT), productionId) ?? idList(prefs.recentProductions, MAX_RECENT); });
}

/** Pin or unpin a production on Home. Returns the new list, or an error when there are already eight. */
export async function setStarred(userId: number, productionId: number, on: boolean): Promise<{ starred: number[] } | { error: string }> {
  let out: number[] = [];
  let full = false;
  await updatePrefs(userId, prefs => {
    const now = idList(prefs.starredProductions, MAX_STARRED).filter(x => x !== productionId);
    if (on && now.length >= MAX_STARRED) { full = true; out = now; return; }
    out = on ? [productionId, ...now] : now;
    if (out.length) prefs.starredProductions = out; else delete prefs.starredProductions;
  });
  return full ? { error: `You can pin ${MAX_STARRED} productions at most. Unpin one first.` } : { starred: out };
}

export type ShowCard = { id: number; name: string; color: string | null; venue: string | null; status: string };
export type HomeShows = { starred: ShowCard[]; recent: ShowCard[]; week: import("./myShowsCore").WeekDay[] };

/**
 * Home's pinned shows, recently viewed shows and My week, for this person. Only productions they may see
 * (the productions list's rule: their teams unless they see all, within their companies; never archived).
 */
export async function homeShows(viewer: { id: number; role: string; permissions: string | null }, calEvents: import("./myShowsCore").WeekEvent[]): Promise<HomeShows> {
  const { parsePerms, canAccess } = await import("./permissions");
  const { companyLimit } = await import("./companyScope");
  const { myWeek } = await import("./myShowsCore");
  const perms = parsePerms(viewer.permissions);
  const { starred, recent } = await myShowIds(viewer.id);
  const where: Record<string, unknown> = { archived: false };
  if (viewer.role !== "admin" && (viewer.role === "client" || viewer.role === "freelancer" || !perms.allProductions)) where.team = { some: { userId: viewer.id } };
  const limit = viewer.role === "admin" ? null : await companyLimit(viewer.id);
  if (limit) where.entityId = { in: limit };
  const seeShows = canAccess(perms, "productions", viewer.role);
  const now = new Date();
  const [shows, mine, tasks] = await Promise.all([
    seeShows && (starred.length || recent.length) ? prisma.production.findMany({ where: { ...where, id: { in: [...new Set([...starred, ...recent])] } }, select: { id: true, name: true, color: true, venue: true, status: true, venueRef: { select: { name: true, city: true } } } }) : [],
    seeShows ? prisma.production.findMany({ where: { ...where, team: { some: { userId: viewer.id } } }, select: { id: true } }) : [],
    canAccess(perms, "tasks", viewer.role) ? prisma.task.findMany({ where: { assigneeUserId: viewer.id, status: { not: "done" }, dueDate: { lte: new Date(now.getTime() + 7 * 86400e3) } }, select: { id: true, title: true, dueDate: true, production: { select: { name: true } } }, orderBy: { dueDate: "asc" }, take: 40 }) : [],
  ]);
  const byId = new Map(shows.map(s => [s.id, { id: s.id, name: s.name, color: s.color, status: s.status, venue: s.venueRef ? [s.venueRef.name, s.venueRef.city].filter(Boolean).join(", ") : s.venue }]));
  const pick = (ids: number[]) => ids.map(i => byId.get(i)).filter((x): x is ShowCard => !!x);
  const myShowSet = new Set([...mine.map(m => m.id), ...starred.filter(i => byId.has(i))]);
  return {
    starred: pick(starred),
    recent: pick(recent.filter(i => !starred.includes(i))).slice(0, 4),
    week: myWeek(calEvents, tasks.map(t => ({ ...t, dueDate: t.dueDate?.toISOString() ?? null })), myShowSet, now),
  };
}
