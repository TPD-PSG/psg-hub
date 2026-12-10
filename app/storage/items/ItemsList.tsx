"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { inp } from "../bookings/BookingForm";
import { ItemTable, type ItemRow } from "./ui";

export default function ItemsList() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [out, setOut] = useState(false);
  const [data, setData] = useState<{ items: ItemRow[]; counts: { in: number; out: number } } | null>(null);
  const [failed, setFailed] = useState(false);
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
      </form>
      {failed ? <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Items couldn&apos;t be loaded. Storage is for PSG staff with the Storage area.</p>
        : !data ? <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Loading…</p>
        : <ItemTable items={data.items} showBooking empty={q ? "Nothing matches." : out ? "Nothing is out." : "No items in storage yet."} />}
    </div>
  );
}
