// Group H&S stage 6 (board 7): "My H&S", laid out for a phone.
import { serverApi } from "@/lib/serverApi";
import type { MyHs } from "@/lib/hsIncidents";
import MyHsView from "./MyHsView";

export const metadata = { title: "My H&S · PSG Hub" };

export default async function MyHsPage() {
  const data = await serverApi<MyHs>("/api/hs/me");
  if (!data || !("toSign" in data)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>My H&amp;S is for Hub staff.</p>;
  return <div className="max-w-xl mx-auto"><MyHsView data={data} /></div>;
}
