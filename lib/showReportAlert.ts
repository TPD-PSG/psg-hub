// Tell a show's PSG team that a show report has come in, with its summary (kind "show_report").
// People who chose "all shows I can see" (My notifications → Settings, 6 Dec 2026) get every show
// they can open as well. Each person chooses in My notifications → Settings whether it comes in the Hub, by email,
// WhatsApp or Teams. Never holds up the import: failures are only logged.
import { prisma } from "@/lib/prisma";
import { deliver } from "@/lib/notifyPrefs";
import { reportAlert, whichShowAlert, watcherSees } from "@/lib/showReportAlertCore";
import type { ShowChoice } from "@/lib/importAttention";
import { parsePerms, hiddenSectionsFor } from "@/lib/permissions";
import { companyLimit } from "@/lib/companyScope";

type Watcher = { id: number; role: string; allProductions: boolean; reportsHidden: boolean; limit: number[] | null };

/** Everyone who chose show reports for all shows, ready to check against each show. */
async function watchers(): Promise<Watcher[]> {
  const users = await prisma.user.findMany({
    where: { showReportsAll: true, deactivatedAt: null, role: { in: ["admin", "member"] } },
    select: { id: true, role: true, permissions: true },
  });
  return Promise.all(users.map(async u => ({
    id: u.id, role: u.role,
    allProductions: !!parsePerms(u.permissions).allProductions,
    reportsHidden: hiddenSectionsFor(u.role, u.permissions).has("reports"),
    limit: u.role === "admin" ? null : await companyLimit(u.id),
  })));
}
const watching = (ws: Watcher[], entityId: number | null) => ws.filter(w => watcherSees(w, entityId)).map(w => w.id);

export async function alertShowReports(productionId: number, reportIds: number[], exceptUserId?: number | null) {
  try {
    if (!reportIds.length) return;
    const show = await prisma.production.findUnique({
      where: { id: productionId },
      select: { name: true, entityId: true, team: { where: { user: { deactivatedAt: null, role: { in: ["admin", "member"] } } }, select: { userId: true } } },
    });
    const people = [...new Set([...(show?.team.map(t => t.userId) ?? []), ...(show ? watching(await watchers(), show.entityId) : [])])].filter(u => u !== exceptUserId);
    if (!show || !people.length) return;
    const reports = await prisma.showReport.findMany({ where: { id: { in: reportIds } }, orderBy: { reportDate: "asc" } });
    for (const r of reports) {
      const a = reportAlert(show.name, r, productionId);
      await deliver(people.map(userId => ({ userId, ...a, kind: "show_report" as const })));
    }
  } catch (e) {
    console.error("[show-report alert]", e instanceof Error ? e.message : e);
  }
}

/** A report email could be for any of these same-named shows: ask each show's team to choose. Each person once. */
export async function alertWhichShow(choices: ShowChoice[], subject: string, from: string | null) {
  try {
    const told = new Set<number>();
    const ws = await watchers();
    // Other shows' venues are only named to a team in the same company (round 4 audit)
    const entityOf = new Map((await prisma.production.findMany({ where: { id: { in: choices.map(c => c.id) } }, select: { id: true, entityId: true } })).map(p => [p.id, p.entityId]));
    for (const c of choices) {
      const team = await prisma.productionTeam.findMany({
        where: { productionId: c.id, user: { deactivatedAt: null, role: { in: ["admin", "member"] } } },
        select: { userId: true },
      });
      const people = [...new Set([...team.map(t => t.userId), ...watching(ws, entityOf.get(c.id) ?? null)])].filter(u => !told.has(u));
      people.forEach(u => told.add(u));
      if (!people.length) continue;
      const a = whichShowAlert(c, choices.filter(o => o.id !== c.id).map(o => (entityOf.get(o.id) === entityOf.get(c.id) ? o : { ...o, place: null })), subject, from);
      await deliver(people.map(userId => ({ userId, ...a, kind: "show_report" as const })));
    }
  } catch (e) {
    console.error("[which-show alert]", e instanceof Error ? e.message : e);
  }
}
