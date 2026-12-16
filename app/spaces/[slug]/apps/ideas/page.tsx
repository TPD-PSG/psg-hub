// Apps development stage 10 (16 Dec 2026): the ideas inbox. Apps tick to look; scoring and deciding need
// "Can act in the apps" (checked again by the API). ?idea=<id> opens one.
import { appsSpacePage } from "@/lib/appsSpace";
import { listDevApps } from "@/lib/devApps";
import { listIdeas } from "@/lib/devIdeas";
import { IdeasPage } from "@/components/apps/DevIdeas";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ideas · PSG Apps" };

export default async function Page({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ idea?: string }> }) {
  const [{ slug }, { idea }] = await Promise.all([params, searchParams]);
  const { user, base } = await appsSpacePage(slug);
  const [apps, ideas] = await Promise.all([listDevApps(), listIdeas()]);
  return <div className="p-4 sm:p-6"><IdeasPage initial={ideas} apps={apps.map(a => ({ key: a.key, name: a.name }))} canManage={user.canManage} base={base} openId={Number(idea) || null} /></div>;
}
