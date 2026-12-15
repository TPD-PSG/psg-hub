"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { inp } from "../bookings/BookingForm";
import { btnMain, ItemTable, type ItemRow } from "./ui";

type BookingPick = { id: number; number: string; status: string; forWhat: string | null; contactName: string | null; client: { name: string } | null };
// Bookings that can take items (the check-in page says if the deposit still has to clear)
const TAKES_ITEMS = ["confirmed", "live", "ending"];

export default function ItemsList() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [out, setOut] = useState(false);
  const [data, setData] = useState<{ items: ItemRow[]; counts: { in: number; out: number } } | null>(null);
  const [failed, setFailed] = useState(false);
  // Add item (15 Dec 2026, Toby): every item belongs to a booking, so pick the booking, then check it in there
  const [adding, setAdding] = useState(false);
  const [bookings, setBookings] = useState<BookingPick[] | null>(null);
  const startAdd = () => {
    setAdding(a => !a);
    if (!bookings) fetch("/api/storage/bookings").then(r => (r.ok ? r.json() : Promise.reject())).then(j => setBookings((j.bookings as BookingPick[]).filter(b => TAKES_ITEMS.includes(b.status)))).catch(() => setBookings([]));
  };
  useEffect(() => {
    const t = setTimeout(() => {
      fetch(`/api/storage/items?q=${encodeURIComponent(q)}${out ? "&out=1" : ""}`).then(r => (r.ok ? r.json() : Promise.reject())).then(j => { setData(j); setFailed(false); }).catch(() => setFailed(true));
    }, 250);
    return () => clearTimeout(t);
  }, [q, out]);
  // A scanner types the code and Enter: go straight to it
  const go = (e: React.FormEvent) => { e.preventDefault(); if (data?.items.length === 1) router.push(`/storage/items/${encodeURIComponent(data.items[0].code)}`); };
  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={go} className="flex gap-2 flex-wrap items-center">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Scan or type a code, item, reference or client" aria-label="Find an item" style={{ ...inp, maxWidth: 420 }} />
        <span className="flex gap-1">
          {[false, true].map(o => (
            <button key={String(o)} type="button" aria-pressed={out === o} onClick={() => setOut(o)} className="px-3 py-2 rounded text-sm font-bold"
              style={out === o ? { background: "#C9D2F0", color: "#000C3B" } : { border: "1px solid #22307A", color: "var(--psg-muted)" }}>
              {o ? `Out${data ? ` (${data.counts.out})` : ""}` : `In store${data ? ` (${data.counts.in})` : ""}`}
            </button>
          ))}
        </span>
        <button type="button" onClick={startAdd} aria-expanded={adding} style={{ ...btnMain, marginLeft: "auto" }}>+ Add item</button>
      </form>
      {adding && (
        <div className="rounded-lg border p-3 flex flex-col gap-2" style={{ borderColor: "#22307A", background: "#0B1A5C" }}>
          {!bookings ? <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>Loading bookings…</p>
            : !bookings.length ? <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>No bookings can take items yet. Items go in on a confirmed booking: <Link href="/storage/bookings" style={{ color: "#C9D2F0" }}>go to Bookings</Link>.</p>
            : <label className="flex flex-col gap-1 text-xs font-semibold" style={{ color: "var(--psg-muted)" }}>Which booking is it for?
                <select defaultValue="" onChange={e => { if (e.target.value) router.push(`/storage/bookings/${e.target.value}/check-in`); }} style={{ ...inp, maxWidth: 520 }}>
                  <option value="">Pick a booking</option>
                  {bookings.map(b => <option key={b.id} value={b.id}>{[b.number, b.client?.name ?? b.contactName, b.forWhat].filter(Boolean).join(" · ")}</option>)}
                </select>
              </label>}
        </div>
      )}
      {failed ? <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Items couldn&apos;t be loaded. Storage is for PSG staff with the Storage area.</p>
        : !data ? <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Loading…</p>
        : <ItemTable items={data.items} showBooking empty={q ? "Nothing matches." : out ? "Nothing is out." : "No items in storage yet."} />}
    </div>
  );
}
