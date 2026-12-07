// Replacing TeamTrack, stage 2a (7 Dec 2026): build a crew booking (job details and the crew plan).
import { notFound } from "next/navigation";
import { serverApi } from "@/lib/serverApi";
import BuildJob, { type PlanData } from "./BuildJob";

export const metadata = { title: "Build a job · PSG Hub" };

export default async function BuildJobPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const data = await serverApi<PlanData>(`/api/crew/plans/${id}`);
  if (!data) notFound();
  return <BuildJob initial={data} />;
}
