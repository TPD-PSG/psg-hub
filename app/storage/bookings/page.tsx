// Storage, stage 2 (9 Dec 2026): every storage booking, newest first, by status.
import Link from "next/link";
import { serverApi } from "@/lib/serverApi";
import StorageTabs from "../StorageTabs";
import BookingsList from "./BookingsList";
import type { BookingRow } from "./BookingForm";

export const metadata = { title: "Storage bookings · PSG Hub" };

export default async function BookingsPage() {
  const data = await serverApi<{ bookings: BookingRow[] }>("/api/storage/bookings");
  if (!data || !("bookings" in data)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Storage is for PSG staff with the Storage area. Ask an admin to tick it for you in Admin › Users.</p>;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white m-0">Storage bookings</h1>
          <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>Pencils, quotes and bookings for the yard and Unit 2</p>
        </div>
        <Link href="/storage/bookings/new" className="px-4 py-2 rounded text-sm font-bold no-underline" style={{ backgroundColor: "#C9D2F0", color: "#000C3B" }}>New booking</Link>
      </div>
      <StorageTabs on="/storage/bookings" />
      <BookingsList bookings={data.bookings} />
    </div>
  );
}
