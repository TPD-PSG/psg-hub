// One stock take's count sheet (8 Dec 2026)
import { notFound } from "next/navigation";
import { serverApi } from "@/lib/serverApi";
import { spaceBySlug } from "@/lib/spaces";
import { staffPageOrMyWork } from "@/lib/spaceStaffPage";
import CountSheet, { type SheetData } from "./CountSheet";

export const metadata = { title: "Stock take · PSG Hub" };

export default async function StockTakePage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  if (!/^[a-z0-9-]{2,30}$/.test(slug) || !/^\d+$/.test(id)) notFound();
  await staffPageOrMyWork(slug, { materials: true });
  const [space, data] = await Promise.all([spaceBySlug(slug), serverApi<SheetData & { error?: string }>(`/api/stock-takes/${id}`)]);
  if (!space || !data || !("take" in data) || data.take.entityId !== space.id) notFound();
  return <CountSheet space={space} initial={data} />;
}
