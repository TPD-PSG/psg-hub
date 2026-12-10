"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fmtDate } from "@/lib/format";
import { card, muted } from "../bookings/BookingForm";
import { btnMain, pill, type RequestRow } from "../items/ui";

const TONE: Record<string, { bg: string; fg: string; label: string }> = {
  open: { bg: "#1A2466", fg: "#C9D2F0", label: "To do" }, done: { bg: "#123B2C", fg: "#7FE0A8", label: "Loaded out" }, declined: { bg: "#3B1220", fg: "#F49AA8", label: "Declined" },
};

export default function RequestsView() {
  const [data, setData] = useState<{ open: RequestRow[]; recent: RequestRow[] } | null>(null);
  useEffect(() => { void fetch("/api/storage/requests").then(r => (r.ok ? r.json() : null)).then(setData).catch(() => {}); }, []);
  if (!data) return <p className="text-sm" style={muted}>Loading…</p>;
  const Card = ({ r }: { r: RequestRow }) => (
    <li className="rounded-lg border p-3 flex flex-wrap justify-between gap-3 items-center" style={card}>
      <div className="flex flex-col gap-1" style={{ minWidth: 0 }}>
        <span className="text-sm"><strong className="text-white">{fmtDate(r.wantedOn)}</strong> · <Link href={`/storage/bookings/${r.booking.id}`} style={{ color: "#C9D2F0" }}>{r.booking.number}</Link> · {r.booking.client?.name ?? r.booking.contactName ?? ""}</span>
        <span className="text-sm" style={muted}>{r.items.map(x => `${x.item.code} ${x.item.name}`).join(", ")}</span>
        <span className="text-xs" style={muted}>Asked by {r.requestedBy}, {fmtDate(r.createdAt)}{r.note ? ` · “${r.note}”` : ""}{r.declineReason ? ` · Declined: ${r.declineReason}` : ""}</span>
      </div>
      <span className="flex gap-2 items-center">
        <span style={{ ...pill, background: TONE[r.status]?.bg, color: TONE[r.status]?.fg }}>{TONE[r.status]?.label ?? r.status}</span>
        {r.status === "open" && <Link href={`/storage/bookings/${r.booking.id}`} className="no-underline" style={btnMain}>Open the booking</Link>}
      </span>
    </li>
  );
  return (
    <div className="flex flex-col gap-4">
      {data.open.length === 0 ? <p className="text-sm m-0" style={muted}>No requests waiting.</p> : <ul className="list-none m-0 p-0 flex flex-col gap-2">{data.open.map(r => <Card key={r.id} r={r} />)}</ul>}
      {data.recent.length > 0 && (<>
        <h2 className="text-base font-bold text-white m-0">Lately</h2>
        <ul className="list-none m-0 p-0 flex flex-col gap-2">{data.recent.map(r => <Card key={r.id} r={r} />)}</ul>
      </>)}
    </div>
  );
}
