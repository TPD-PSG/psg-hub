// Storage, stage 4 (9 Dec 2026): one client item: what the QR label opens.
import { serverApi } from "@/lib/serverApi";
import ItemView, { type ItemData } from "./ItemView";

export const metadata = { title: "Storage item · PSG Hub" };

export default async function ItemPage({ params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code;
  const data = await serverApi<ItemData>(`/api/storage/items/${encodeURIComponent(decodeURIComponent(code))}`);
  if (!data || !("item" in data)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>No item with the code {decodeURIComponent(code)}, or Storage isn&apos;t ticked for you.</p>;
  return <ItemView initial={data} />;
}
