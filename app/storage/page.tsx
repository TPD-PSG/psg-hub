// Storage, stage 1 (9 Dec 2026): the site map. Same API and checks as the browser.
import { serverApi } from "@/lib/serverApi";
import StorageView, { type StorageData } from "./StorageView";

export const metadata = { title: "Storage · PSG Hub" };

export default async function StoragePage() {
  const data = await serverApi<StorageData>("/api/storage/spaces");
  if (!data || !("spaces" in data)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Storage is for PSG staff with the Storage area. Ask an admin to tick it for you in Admin › Users.</p>;
  return <StorageView initial={data} />;
}
