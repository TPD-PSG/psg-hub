"use client";

// Finance → Match invoices (Dec 2026): file supplier invoices against any live show's budget.
// The Hub reads each one and suggests the show, line and spend item; the tally shows how often
// its first suggestion had the right line.
import { useEffect, useState } from "react";
import InvoiceMatcher from "@/components/InvoiceMatcher";

export default function MatchInvoicesTab() {
  const [stats, setStats] = useState<{ right: number; of: number } | null>(null);
  const loadStats = () => fetch("/api/invoice-match/stats").then(r => (r.ok ? r.json() : null)).then(setStats).catch(() => {});
  useEffect(() => { loadStats(); }, []);

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,640px)_minmax(0,320px)] items-start">
      <div className="rounded-lg border p-5" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
        <InvoiceMatcher onFiled={() => loadStats()} />
      </div>
      <aside className="text-sm space-y-3" style={{ color: "var(--psg-muted)" }}>
        <p>Drop in a supplier invoice. The Hub reads it and suggests which show, budget line and spend item it pays for, from the live shows you can see.</p>
        <p>An invoice that quotes one of our PO numbers goes straight to that spend item. If the invoice number is already filed, you&apos;re warned before it&apos;s paid twice.</p>
        <p>Filing it adds it to the spend item&apos;s invoices, updates its gross and net cost, and warns you if that takes it, or the budget line, over.</p>
        {stats && stats.of > 0 && (
          <p className="text-white">First suggestion right on <strong>{stats.right} of the last {stats.of}</strong> invoices.</p>
        )}
      </aside>
    </div>
  );
}
