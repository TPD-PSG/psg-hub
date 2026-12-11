"use client";
// Home: "N waiting for your approval" linking to the Approvals page (11 Dec 2026). Loads after the page,
// so Home isn't slowed by gathering every approval; shows nothing when nothing is waiting.
import { useEffect, useState } from "react";
import Link from "next/link";

export default function ApprovalsWaiting() {
  const [n, setN] = useState(0);
  useEffect(() => { fetch("/api/approvals").then(r => (r.ok ? r.json() : null)).then(j => setN(j?.total ?? 0)).catch(() => {}); }, []);
  if (!n) return null;
  return (
    <Link href="/approvals" className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm hover:opacity-90" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
      <span className="font-semibold text-white">{n} waiting for your approval</span>
      <span style={{ color: "var(--psg-muted)" }}>Approvals →</span>
    </Link>
  );
}
