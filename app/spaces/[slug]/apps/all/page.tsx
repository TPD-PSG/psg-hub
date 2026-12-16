// Apps development (15 Dec 2026): every PSG app by stage (drag to move) or by group. Apps tick; checked fresh.
// Stage 8: launching and live apps still missing privacy, terms or a DPIA.
// Stage 4: a band with this week's dev focus and the next PSG Hub freeze.
import { appsSpacePage } from "@/lib/appsSpace";
import { appCosts, devFocus, listDevApps, reportCounts } from "@/lib/devApps";
import { legalGaps } from "@/lib/devRules";
import { AllAppsBoard } from "@/components/apps/DevAppsViews";
import { FocusBand } from "@/components/apps/DevSchedule";

export const dynamic = "force-dynamic";
export const metadata = { title: "All apps · PSG Apps" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { user, base } = await appsSpacePage(slug);
  const [apps, focus, costs, counts, gaps] = await Promise.all([listDevApps(), devFocus(), appCosts(), reportCounts(), legalGaps()]);
  const all = [...costs.values()];
  const money = { costs: Math.round(all.reduce((t, c) => t + c.monthly, 0) * 100) / 100, missing: new Set(all.flatMap(c => c.lines.filter(l => l.status !== "cancelled" && l.cost == null).map(l => l.softwareId))).size, open: counts.open, urgent: Object.values(counts.byApp).reduce((t, c) => t + c.urgent, 0) };
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <FocusBand focus={focus} base={base} />
      <AllAppsBoard initial={apps} canManage={user.canManage} base={base} money={money} legalGaps={gaps} />
    </div>
  );
}
