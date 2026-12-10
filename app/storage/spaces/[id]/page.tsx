// Storage, stage 4 (9 Dec 2026): a container (or inside space): everything in it, its booking, and the moves.
import { serverApi } from "@/lib/serverApi";
import ContainerView, { type ContainerData } from "./ContainerView";

export const metadata = { title: "Storage space · PSG Hub" };

export default async function SpacePage({ params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const data = await serverApi<ContainerData>(`/api/storage/spaces/${encodeURIComponent(id)}/contents`);
  if (!data || !("space" in data)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>That space couldn&apos;t be found, or Storage isn&apos;t ticked for you.</p>;
  return <ContainerView data={data} />;
}
