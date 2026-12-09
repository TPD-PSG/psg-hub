// Storage, stage 2 (9 Dec 2026): the rate card, long-term discount tiers and storage terms.
import { serverApi } from "@/lib/serverApi";
import type { Rates } from "@/lib/storageBookingCore";
import StorageTabs from "../StorageTabs";
import RatesView from "./RatesView";

export const metadata = { title: "Storage rates · PSG Hub" };

export default async function RatesPage() {
  const data = await serverApi<{ rates: Rates; canEdit: boolean }>("/api/storage/rates");
  if (!data || !("rates" in data)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Storage is for PSG staff with the Storage area. Ask an admin to tick it for you in Admin › Users.</p>;
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold text-white m-0">Storage rates</h1>
        <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>What new bookings start from. Each booking can be changed by hand.</p>
      </div>
      <StorageTabs on="/storage/rates" />
      <RatesView initial={data.rates} canEdit={data.canEdit} />
    </div>
  );
}
