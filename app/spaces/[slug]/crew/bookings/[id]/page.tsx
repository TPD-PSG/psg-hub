// A crew booking inside the Rentals & Crew space (same page as Crew › Bookings › the booking).
import { notFound } from "next/navigation";
import { serverApi } from "@/lib/serverApi";
import BuildJob, { type PlanData } from "@/app/crew/bookings/[id]/BuildJob";
import SpaceCrewFrame, { crewSpaceBase } from "../../SpaceCrewFrame";

export const metadata = { title: "Build a job · PSG Hub" };

export default async function Page({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id: raw } = await params;
  const base = await crewSpaceBase(slug);
  const id = Number(raw);
  if (!Number.isInteger(id)) notFound();
  const data = await serverApi<PlanData>(`/api/crew/plans/${id}`);
  if (!data) notFound();
  return <SpaceCrewFrame base={base}><BuildJob initial={data} /></SpaceCrewFrame>;
}
