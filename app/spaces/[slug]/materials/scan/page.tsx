// Scan out to a build (8 Dec 2026): scan stock QR labels to book items out to a build, or back in
import { notFound } from "next/navigation";
import { serverApi } from "@/lib/serverApi";
import { staffPageOrMyWork } from "@/lib/spaceStaffPage";
import type { MaterialsData } from "../Materials";
import ScanOut from "./ScanOut";

export const metadata = { title: "Scan out · PSG Hub" };

export default async function ScanOutPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ job?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) notFound();
  await staffPageOrMyWork(slug, { materials: true });
  const data = await serverApi<MaterialsData & { error?: string }>(`/api/spaces/${slug}/materials`);
  if (!data || !("space" in data)) notFound();
  return <ScanOut space={data.space} jobs={data.jobs} items={data.items} startJob={sp.job && /^\d+$/.test(sp.job) ? sp.job : ""} />;
}
