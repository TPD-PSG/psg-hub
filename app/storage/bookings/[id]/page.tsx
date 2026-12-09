// Storage, stage 2 (9 Dec 2026): one storage booking: its quote, where it is, and moving it on.
import { serverApi } from "@/lib/serverApi";
import type { Rates } from "@/lib/storageBookingCore";
import type { StorageData } from "../../StorageView";
import type { BookingRow, Options } from "../BookingForm";
import BookingDetail from "./BookingDetail";

export const metadata = { title: "Storage booking · PSG Hub" };

export default async function BookingPage({ params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const [data, spaces, opts] = await Promise.all([
    serverApi<{ booking: BookingRow; rates: Rates; clashes: string[]; canEdit: boolean }>(`/api/storage/bookings/${encodeURIComponent(id)}`),
    serverApi<StorageData>("/api/storage/spaces"),
    serverApi<{ options: Options }>("/api/storage/bookings?options=1"),
  ]);
  if (!data || !("booking" in data) || !spaces || !("spaces" in spaces) || !opts || !("options" in opts)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>That booking couldn&apos;t be found, or Storage isn&apos;t ticked for you.</p>;
  return <BookingDetail key={`${data.booking.id}-${data.booking.status}`} initial={data} spaces={spaces.spaces} options={opts.options} />;
}
