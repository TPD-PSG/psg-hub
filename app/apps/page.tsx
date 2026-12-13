// The Apps space (13 Dec 2026): PSG's own software at a glance. Support, requests and billing from x-over,
// Stage Door, Stagecycle and Nightrun, each asked by the Hub server to server. Admins, and PSG staff with
// the Apps tick in Admin → Users. Same API and checks as the browser.
import { redirect } from "next/navigation";
import { serverApi } from "@/lib/serverApi";
import { appsViewer } from "@/lib/appsFeed";
import type { AppsOverview } from "@/lib/appsFeedCore";
import AppsView from "./AppsView";

export const metadata = { title: "PSG Apps · PSG Hub" };

export default async function AppsPage() {
  const viewer = await appsViewer();
  if (!viewer) redirect("/");
  const data = await serverApi<AppsOverview>("/api/apps/overview");
  return <AppsView initial={data && Array.isArray(data.apps) ? data : null} canCreate={viewer.canCreate} />;
}
