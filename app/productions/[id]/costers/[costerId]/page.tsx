// A staffing coster on a production (3 Dec 2026). Access is checked by its API (PSG staff who can
// open the production's Crew tab).
import { notFound } from "next/navigation";
import CosterEditor from "./CosterEditor";

export const metadata = { title: "Staffing coster · PSG Hub" };

export default async function CosterPage({ params }: { params: Promise<{ id: string; costerId: string }> }) {
  const { id, costerId } = await params;
  if (!/^\d+$/.test(id) || !/^\d+$/.test(costerId)) notFound();
  return <div className="max-w-[1600px] mx-auto px-4 py-6"><CosterEditor productionId={Number(id)} costerId={Number(costerId)} /></div>;
}
