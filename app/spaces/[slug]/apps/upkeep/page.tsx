// Apps development stage 9 (16 Dec 2026): Health and renewals across the launching and live apps: up or down,
// incidents, and renewals 30 days ahead. Apps tick to look; acting needs "Can act in the apps" (checked by the API).
import { appsSpacePage } from "@/lib/appsSpace";
import { listDevApps } from "@/lib/devApps";
import { upkeepView } from "@/lib/devHealth";
import { UpkeepPage } from "@/components/apps/DevHealth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Health and renewals · PSG Apps" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { user, base } = await appsSpacePage(slug);
  const [apps, view] = await Promise.all([listDevApps(), upkeepView()]);
  return <div className="p-4 sm:p-6"><UpkeepPage initial={view} apps={apps.map(a => ({ key: a.key, name: a.name }))} canManage={user.canManage} base={base} /></div>;
}
