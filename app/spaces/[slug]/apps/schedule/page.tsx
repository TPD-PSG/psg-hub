// Apps development stage 4 (15 Dec 2026): the dev schedule and PSG Hub notices. Apps tick to look; booking time,
// closing weeks and notices need "Can act in the apps" (checked again by /api/apps/dev/schedule and /notices).
import { appsSpacePage } from "@/lib/appsSpace";
import { listDevApps, listNotices, scheduleFor } from "@/lib/devApps";
import { DevSchedule } from "@/components/apps/DevSchedule";
import { londonToday } from "@/lib/today";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dev schedule · PSG Apps" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { user, base } = await appsSpacePage(slug);
  const [apps, sched, notices] = await Promise.all([listDevApps(), scheduleFor(londonToday(), 12), listNotices()]);
  return <div className="p-4 sm:p-6"><DevSchedule apps={apps} initial={sched} notices={notices} canManage={user.canManage} base={base} /></div>;
}
