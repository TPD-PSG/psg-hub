// Apps development (15 Dec 2026): one app's page, tabs starting on Overview. Apps tick to look; changes need
// "Can act in the apps" (checked again by /api/apps/dev/<key>).
import { notFound } from "next/navigation";
import { appsSpacePage } from "@/lib/appsSpace";
import { devAppHistory, getDevApp, listDevApps, roadmapFor, whiteboardImport, workFor, reportsFor, releasesFor, launchFor, costsFor, domainsFor, revenueFor, numbersFor } from "@/lib/devApps";
import { rulesFor } from "@/lib/devRules";
import { healthTab } from "@/lib/devHealth";
import { allLinks, workAffecting } from "@/lib/devIdeas";
import { AppPage } from "@/components/apps/DevAppsViews";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ key: string }> }) {
  const app = await getDevApp((await params).key).catch(() => null);
  return { title: `${app?.name ?? "App"} · PSG Apps` };
}

export default async function Page({ params, searchParams }: { params: Promise<{ slug: string; key: string }>; searchParams: Promise<{ tab?: string; item?: string; report?: string }> }) {
  const [{ slug, key }, { tab, item, report }] = await Promise.all([params, searchParams]);
  const { user, base } = await appsSpacePage(slug);
  const app = await getDevApp(key);
  if (!app) notFound();
  const [apps, history, roadmap, wb, work] = await Promise.all([listDevApps(), devAppHistory(app.id), roadmapFor(app.id), app.roadmapMovedAt ? null : whiteboardImport(app.key), workFor(app.id)]);
  const [reports, releases] = await Promise.all([reportsFor(app.id), releasesFor(app.id)]);
  const [items, costs, domains, revenue] = await Promise.all([launchFor(app.id), costsFor(app.id), domainsFor(app.id, app.domains), tab === "launch" || tab === "numbers" || !tab || tab === "overview" ? revenueFor(app) : Promise.resolve({ source: "none" as const })]);
  // stage 7: the Numbers tab's own figures, only when it's open (it asks the app's live feed)
  const numbers = tab === "numbers" ? await numbersFor(app) : null;
  // stage 8: Rules and brand, only when it's open
  const rules = tab === "rules" ? await rulesFor(app.id) : null;
  const health = tab === "health" ? await healthTab(app.id) : null;
  // stage 10: links between apps (Overview and when planning work) and work elsewhere that affects this app
  const [appLinks, affecting] = await Promise.all([allLinks(), tab === "work" ? workAffecting(app.key) : Promise.resolve([])]);
  const origin = (process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group").replace(/\/$/, "");
  return <div className="p-4 sm:p-6"><AppPage key={app.key} initial={app} apps={apps} history={history} canManage={user.canManage} base={base} tab={tab ?? "overview"} roadmap={roadmap} whiteboardReady={wb?.items.length ?? 0} work={work} workOpen={Number(item) || null} reports={reports} releases={releases} reportOpenId={Number(report) || null} origin={origin} launch={{ items, costs, domains, revenue }} numbers={numbers} rules={rules} health={health} appLinks={appLinks} affecting={affecting} /></div>;
}
