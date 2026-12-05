// Tell a show's PSG team that a show report has come in, with its summary (kind "show_report").
// Each person chooses in My notifications → Settings whether it comes in the Hub, by email,
// WhatsApp or Teams. Never holds up the import: failures are only logged.
import { prisma } from "@/lib/prisma";
import { deliver } from "@/lib/notifyPrefs";
import { reportAlert } from "@/lib/showReportAlertCore";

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
