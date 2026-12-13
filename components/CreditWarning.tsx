"use client";
// A warning when a client owes more than their credit limit (13 Dec 2026). Shows nothing otherwise.
import { useEffect, useState } from "react";
import { fmtMoney } from "@/lib/format";

export default function CreditWarning({ clientId, className = "" }: { clientId: number | string | null | undefined; className?: string }) {
  const [s, setS] = useState<{ over: boolean; creditLimit?: number; owed?: number } | null>(null);
  useEffect(() => {
    let live = true;
    const id = Number(clientId);
    if (!id) return;
    fetch(`/api/clients/${id}/credit`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(j => { if (live) setS(j); }).catch(() => {});
    return () => { live = false; };
  }, [clientId]);
  if (!Number(clientId) || !s?.over) return null;
  return (
    <p role="alert" className={`text-xs rounded px-2 py-1.5 ${className}`} style={{ backgroundColor: "rgba(248,113,113,0.12)", color: "#fca5a5" }}>
      Over their credit limit{s.creditLimit != null && s.owed != null ? `: owes ${fmtMoney(s.owed)} against ${fmtMoney(s.creditLimit, { whole: true })}` : ""}. Check with Finance before taking on more work.
    </p>
  );
}
