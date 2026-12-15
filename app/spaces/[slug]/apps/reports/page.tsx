// Apps development stage 5 (15 Dec 2026): bugs, feedback and support messages open across every app, with the
// emails still to sort. Apps tick to look; acting needs "Can act in the apps" (checked again by the API).
import { appsSpacePage } from "@/lib/appsSpace";
import { listDevApps, openReports } from "@/lib/devApps";
import { ReportsPage } from "@/components/apps/DevReports";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bugs and feedback · PSG Apps" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { user, base } = await appsSpacePage(slug);
  const [apps, reports] = await Promise.all([listDevApps(), openReports()]);
  return <div className="p-4 sm:p-6"><ReportsPage apps={apps} initial={reports} canManage={user.canManage} base={base} /></div>;
}
