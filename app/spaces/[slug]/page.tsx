// A company's space (e.g. The Workshop Stoke): loaded on the server like the rest of the Hub.
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { serverApi } from "@/lib/serverApi";
import SpaceHome, { type SpaceData } from "./SpaceHome";
import type { BoardData } from "./noticeboard/Noticeboard";
import { staffPageOrMyWork } from "@/lib/spaceStaffPage";
import { spaceBySlug } from "@/lib/spaces";
import { rentalsData } from "./rentalsPage";
import RentalsHome from "./RentalsHome";
import { appsSpacePage } from "@/lib/appsSpace";
import { appsHealth, appsOverview } from "@/lib/appsFeed";
import { AppsHome } from "@/components/apps/AppsViews";

export default async function SpacePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) notFound();
  const kind = (await spaceBySlug(slug).catch(() => null))?.kind;
  // PSG Apps (13 Dec 2026): PSG's software at a glance, for admins and staff with the Apps tick (checked fresh)
  if (kind === "apps") {
    const { user, base } = await appsSpacePage(slug);
    const [overview, health] = await Promise.all([appsOverview(), appsHealth()]);
    return <div className="p-4 sm:p-6"><AppsHome initial={overview} initialHealth={health} canManage={user.canManage} base={base} /></div>;
  }
  await staffPageOrMyWork(slug); // freelancers work from My work
  // PSG Rentals & Crew: what's going out, what's out, quotes and kit in repair
  if (kind === "rentals") {
    const [rentals, session] = await Promise.all([rentalsData(slug), auth()]);
    return <RentalsHome data={rentals} firstName={(session?.user?.name ?? "").trim().split(/\s+/)[0] || "team"} />;
  }
  const [data, session, board] = await Promise.all([serverApi<SpaceData & { error?: string }>(`/api/spaces/${slug}`), auth(), serverApi<BoardData>(`/api/spaces/${slug}/noticeboard`)]);
  if (!data || !("space" in data)) notFound();
  const firstName = (session?.user?.name ?? "").trim().split(/\s+/)[0] || "team";
  return <SpaceHome data={data} firstName={firstName} board={board && "posts" in board ? board : null} />;
}
