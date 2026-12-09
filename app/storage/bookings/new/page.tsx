// Storage, stage 2 (9 Dec 2026): a new storage booking (?space= from the map, ?deal= from a won deal).
import Link from "next/link";
import { serverApi } from "@/lib/serverApi";
import type { StorageData } from "../../StorageView";
import BookingForm, { type Options } from "../BookingForm";

export const metadata = { title: "New storage booking · PSG Hub" };

export default async function NewBookingPage({ searchParams }: { searchParams: Promise<{ space?: string; deal?: string }> }) {
  const sp = await searchParams;
  const [spaces, opts] = await Promise.all([serverApi<StorageData>("/api/storage/spaces"), serverApi<{ options: Options }>("/api/storage/bookings?options=1")]);
  if (!spaces || !("spaces" in spaces) || !opts || !("options" in opts)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Storage is for PSG staff with the Storage area. Ask an admin to tick it for you in Admin › Users.</p>;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-white m-0">New storage booking</h1>
        <Link href="/storage/bookings" className="px-4 py-2 rounded text-sm font-bold no-underline" style={{ border: "1px solid #C9D2F0", color: "#C9D2F0" }}>Cancel</Link>
      </div>
      <BookingForm options={opts.options} spaces={spaces.spaces} presetSpace={Number(sp.space) || undefined} presetDeal={Number(sp.deal) || undefined} />
    </div>
  );
}
