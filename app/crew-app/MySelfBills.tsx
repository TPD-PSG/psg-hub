"use client";

// Crew app (stage 4b parts 2 and 3, 7 Dec 2026), on Earnings for crew: a banner when their self-billing
// agreement needs signing (or renewing), and the self-billed invoices we've made for them, each one
// to open as a PDF.
import { useEffect, useState } from "react";
import Link from "next/link";
import { crewUi } from "./CrewAppShell";
import type { SelfBillDoc } from "@/lib/selfBillCore";

type Agreement = { type: string; state: string; canBill: boolean; due: string | null };
type Bill = { id: number; reference: string; payDay: string | null; company: string | null; total: number; paid: boolean };

const money = (n: number) => "£" + n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (s: string) => new Date(`${s.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const ASK: Record<string, string> = {
  unsigned: "Sign the self-billing agreement so we can pay you.",
  new_wording: "The self-billing agreement has changed. Sign the new one so we can keep paying you.",
  review_due: "Your self-billing agreement is due for renewal. Sign it again to keep being paid.",
};

export default function MySelfBills() {
  const [a, setA] = useState<Agreement | null>(null);
  const [bills, setBills] = useState<Bill[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/crew-app/agreement").then(r => (r.ok ? r.json() : null)).then(setA).catch(() => null);
    fetch("/api/crew-app/self-bills").then(r => (r.ok ? r.json() : null)).then(j => setBills(j?.bills ?? [])).catch(() => setBills([]));
  }, []);

  async function open(id: number) {
    setErr(null);
    const r = await fetch(`/api/crew-app/self-bills/${id}`).catch(() => null);
    if (!r?.ok) { setErr("Couldn't open that invoice. Try again."); return; }
    const doc = (await r.json()) as SelfBillDoc;
    const { downloadSelfBill } = await import("@/lib/selfBillPdf");
    downloadSelfBill(doc);
  }

  const ask = a && a.type === "crew" ? ASK[a.state] : undefined;
  return (
    <>
      {ask && (
        <section aria-label="Self-billing agreement" style={{ ...crewUi.card, background: "#fffbeb", borderColor: "#fcd34d", display: "flex", flexDirection: "column", gap: 8 }}>
          <p style={{ margin: 0, fontWeight: 700 }}>{ask}</p>
          {a?.state === "review_due" && a.due && <p style={{ margin: 0, fontSize: 14, color: "#78350f" }}>Renew by {day(a.due)}.</p>}
          <Link href="/crew-app/agreement" style={{ alignSelf: "flex-start", minHeight: 44, display: "inline-flex", alignItems: "center", padding: "0 16px", borderRadius: 8, background: crewUi.navy, color: "#fff", fontWeight: 700, textDecoration: "none" }}>Read and sign</Link>
        </section>
      )}
      {bills && bills.length > 0 && (
        <section aria-label="Your self-billed invoices" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <p style={crewUi.label}>Your invoices</p>
          {err && <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{err}</p>}
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            {bills.map(b => (
              <li key={b.id} style={{ ...crewUi.card, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                  <span style={{ fontWeight: 700 }}>{b.reference} · {money(b.total)}</span>
                  <span style={{ fontSize: 13, ...crewUi.muted }}>{b.paid ? "Paid" : "To be paid"}{b.payDay ? ` ${day(b.payDay)}` : ""}{b.company ? ` · ${b.company}` : ""}</span>
                </div>
                <button type="button" onClick={() => open(b.id)} style={{ minHeight: 44, padding: "0 14px", borderRadius: 8, border: `2px solid ${crewUi.navy}`, background: "#fff", color: crewUi.navy, fontWeight: 700, cursor: "pointer" }}>PDF</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
