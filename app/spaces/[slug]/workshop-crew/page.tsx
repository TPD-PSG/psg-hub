// Replacing TeamTrack, TWS stage part b (7 Dec 2026): who's in the workshop, week by week
import { notFound } from "next/navigation";
import { serverApi } from "@/lib/serverApi";
import { staffPageOrMyWork } from "@/lib/spaceStaffPage";
import WorkshopCrewView, { type GridData } from "./WorkshopCrewView";

export default async function WorkshopCrew({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) notFound();
  await staffPageOrMyWork(slug); // freelancers work from My work
  const data = await serverApi<GridData & { error?: string }>(`/api/spaces/${slug}/workshop-crew?weeks=8`);
  if (!data || !("rows" in data)) notFound();
  return <WorkshopCrewView initial={data} />;
}
