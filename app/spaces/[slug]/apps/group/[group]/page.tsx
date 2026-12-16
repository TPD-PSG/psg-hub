// Apps development (15 Dec 2026): one group's apps (Shows and audiences, Events and on site, Kit and touring,
// PSG products) and how they connect. Apps tick; checked fresh.
import { notFound } from "next/navigation";
import { appsSpacePage } from "@/lib/appsSpace";
import { listDevApps, nowItems } from "@/lib/devApps";
import { GROUP_KEYS, groupLabel, type DevGroup } from "@/lib/devAppsCore";
import { GroupView } from "@/components/apps/DevAppsViews";
import { allLinks } from "@/lib/devIdeas";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ group: string }> }) {
  const { group } = await params;
  return { title: `${GROUP_KEYS.includes(group as DevGroup) ? groupLabel(group) : "Apps"} · PSG Apps` };
}

export default async function Page({ params }: { params: Promise<{ slug: string; group: string }> }) {
  const { slug, group } = await params;
  const { base } = await appsSpacePage(slug);
  if (!GROUP_KEYS.includes(group as DevGroup)) notFound();
  return <div className="p-4 sm:p-6"><GroupView group={group as DevGroup} apps={await listDevApps()} now={await nowItems()} base={base} appLinks={await allLinks()} /></div>;
}
