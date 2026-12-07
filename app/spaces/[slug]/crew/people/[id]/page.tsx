// One person's crew profile inside the Rentals & Crew space (same page as the crew directory's).
import { notFound } from "next/navigation";
import { serverApi } from "@/lib/serverApi";
import CrewProfile, { type Profile } from "@/app/crew/[id]/CrewProfile";
import SpaceCrewFrame, { crewSpaceBase } from "../../SpaceCrewFrame";

export default async function Page({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const base = await crewSpaceBase(slug);
  if (!/^\d+$/.test(id)) notFound();
  const data = await serverApi<Profile>(`/api/crew/${id}/profile`);
  return <SpaceCrewFrame base={base}><CrewProfile id={Number(id)} initial={data} /></SpaceCrewFrame>;
}
