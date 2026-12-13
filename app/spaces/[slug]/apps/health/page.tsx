// PSG Apps space: Health (13 Dec 2026). Admins and PSG staff with the Apps tick; checked fresh (lib/appsSpace.ts).
import { appsSpacePage } from "@/lib/appsSpace";
import { appsHealth } from "@/lib/appsFeed";
import { AppsHealthView } from "@/components/apps/AppsViews";

export const dynamic = "force-dynamic";
export const metadata = { title: "Health · PSG Apps" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await appsSpacePage(slug);
  return <div className="p-4 sm:p-6"><AppsHealthView initial={await appsHealth()} /></div>;
}
