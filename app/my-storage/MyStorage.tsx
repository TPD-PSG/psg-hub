"use client";

import { useState } from "react";
import StorageQuoteCard from "@/components/StorageQuoteCard";
import type { QuoteData } from "@/lib/storageBookingCore";

export default function MyStorage({ initial }: { initial: { id: number; quote: QuoteData }[] }) {
  const [list, setList] = useState(initial);
  if (!list.length) return <p style={{ color: "var(--tws-muted)", margin: 0 }}>No storage quotes or bookings yet. Ask us for a quote and it will show here.</p>;
  return (
    <>
      {list.map(b => (
        <StorageQuoteCard key={b.id} quote={b.quote} askName={false} onAccept={async body => {
          const res = await fetch(`/api/my-storage/${b.id}/accept`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
          const json = res ? await res.json().catch(() => ({})) : {};
          if (!res?.ok) return json.error ?? "That didn't go through. Try again.";
          setList(json.bookings);
          return null;
        }} />
      ))}
    </>
  );
}
