// Stock takes for a workshop (8 Dec 2026): start one, carry on with the open one, and past ones
import { notFound } from "next/navigation";
import { serverApi } from "@/lib/serverApi";
import { staffPageOrMyWork } from "@/lib/spaceStaffPage";
import StockTakes, { type TakesData } from "./StockTakes";

export const metadata = { title: "Stock take · PSG Hub" };

export default async function StockTakesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) notFound();
  await staffPageOrMyWork(slug, { materials: true });
  const data = await serverApi<TakesData & { error?: string }>(`/api/spaces/${slug}/stock-takes`);
  if (!data || !("space" in data)) notFound();
  return <StockTakes initial={data} />;
}
