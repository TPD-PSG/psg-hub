// Apps development (15 Dec 2026): every PSG app by stage (drag to move) or by group. Apps tick; checked fresh.
import { appsSpacePage } from "@/lib/appsSpace";
import { listDevApps } from "@/lib/devApps";
import { AllAppsBoard } from "@/components/apps/DevAppsViews";

export const dynamic = "force-dynamic";
export const metadata = { title: "All apps · PSG Apps" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { user, base } = await appsSpacePage(slug);
  return <div className="p-4 sm:p-6"><AllAppsBoard initial={await listDevApps()} canManage={user.canManage} base={base} /></div>;
}
