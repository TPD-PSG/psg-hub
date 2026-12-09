"use client";

import { useState } from "react";
import StorageQuoteCard from "@/components/StorageQuoteCard";
import type { QuoteData } from "@/lib/storageBookingCore";

export default function QuoteLinkView({ token, initial }: { token: string; initial: QuoteData }) {
  const [q, setQ] = useState(initial);
  return (
    <StorageQuoteCard quote={q} askName onAccept={async b => {
      const res = await fetch(`/api/storage-quote/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }).catch(() => null);
      const json = res ? await res.json().catch(() => ({})) : {};
      if (!res?.ok) return json.error ?? "That didn't go through. Try again.";
      setQ(json.quote);
      return null;
    }} />
  );
}
