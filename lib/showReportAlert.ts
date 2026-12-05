// Tell a show's PSG team that a show report has come in, with its summary (kind "show_report").
// Each person chooses in My notifications → Settings whether it comes in the Hub, by email,
// WhatsApp or Teams. Never holds up the import: failures are only logged.
import { prisma } from "@/lib/prisma";
import { deliver } from "@/lib/notifyPrefs";
import { reportAlert, whichShowAlert } from "@/lib/showReportAlertCore";
import type { ShowChoice } from "@/lib/importAttention";

export async function alertShowReports(productionId: number, reportIds: number[], exceptUserId?: number | null) {
  try {
    if (!reportIds.length) return;
    const show = await prisma.production.findUnique({
      where: { id: productionId },
      select: { name: true, team: { where: { user: { deactivatedAt: null, role: { in: ["admin", "member"] } } }, select: { userId: true } } },
    });
    const people = [...new Set(show?.team.map(t => t.userId) ?? [])].filter(u => u !== exceptUserId);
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
    // Other shows' venues are only named to a team in the same company (round 4 audit)
    const entityOf = new Map((await prisma.production.findMany({ where: { id: { in: choices.map(c => c.id) } }, select: { id: true, entityId: true } })).map(p => [p.id, p.entityId]));
    for (const c of choices) {
      const team = await prisma.productionTeam.findMany({
        where: { productionId: c.id, user: { deactivatedAt: null, role: { in: ["admin", "member"] } } },
        select: { userId: true },
      });
      const people = [...new Set(team.map(t => t.userId))].filter(u => !told.has(u));
      people.forEach(u => told.add(u));
      if (!people.length) continue;
      const a = whichShowAlert(c, choices.filter(o => o.id !== c.id).map(o => (entityOf.get(o.id) === entityOf.get(c.id) ? o : { ...o, place: null })), subject, from);
      await deliver(people.map(userId => ({ userId, ...a, kind: "show_report" as const })));
    }
  } catch (e) {
    console.error("[which-show alert]", e instanceof Error ? e.message : e);
  }
}
