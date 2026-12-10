// Storage, stage 4 (9 Dec 2026): checking a booking's items in, one by one or from a list.
import { serverApi } from "@/lib/serverApi";
import CheckIn, { type ItemsData } from "./CheckIn";

export const metadata = { title: "Check in items · PSG Hub" };

export default async function CheckInPage({ params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const data = await serverApi<ItemsData>(`/api/storage/bookings/${encodeURIComponent(id)}/items`);
  if (!data || !("booking" in data)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>That booking couldn&apos;t be found, or Storage isn&apos;t ticked for you.</p>;
  return <CheckIn initial={data} />;
}
