// Apps development (15 Dec 2026): every PSG app by stage (drag to move) or by group. Apps tick; checked fresh.
// Stage 4: a band with this week's dev focus and the next PSG Hub freeze.
import { appsSpacePage } from "@/lib/appsSpace";
import { devFocus, listDevApps } from "@/lib/devApps";
import { AllAppsBoard } from "@/components/apps/DevAppsViews";
import { FocusBand } from "@/components/apps/DevSchedule";

export const dynamic = "force-dynamic";
export const metadata = { title: "All apps · PSG Apps" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { user, base } = await appsSpacePage(slug);
  const [apps, focus] = await Promise.all([listDevApps(), devFocus()]);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <FocusBand focus={focus} base={base} />
      <AllAppsBoard initial={apps} canManage={user.canManage} base={base} />
    </div>
  );
}
