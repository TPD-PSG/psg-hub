// Replacing TeamTrack, stage 1a: one person's profile. Arrives with its data (same API and checks as the browser).
import { notFound } from "next/navigation";
import { serverApi } from "@/lib/serverApi";
import CrewProfile, { type Profile } from "./CrewProfile";

export default async function CrewProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const data = await serverApi<Profile>(`/api/crew/${id}/profile`);
  return <CrewProfile id={Number(id)} initial={data} />;
}
