"use client";

// Replacing TeamTrack, TWS stage part d (7 Dec 2026): freelancer invoices to TWS, checked against their
// booking and TWS PO. No PO = send back. Workshop managers approve; Finance then pays (payment runs).
import { useState } from "react";
import Link from "next/link";
import { alertDialog } from "@/components/Dialogs";
import type { SpaceTheme } from "@/lib/spaces";
import { btnLine, btnSolid, card, input, muted, pageHeader } from "@/lib/twsUi";

type Inv = {
  id: number; reference: string | null; freelancer: string; net: number; vat: number; sent: string;
  job: { id: number; label: string } | null; po: { number: string; total: number | null; invoiced: number | null } | null; days: number | null;
  approval: string; approvedBy: string | null; note: string | null; paid: boolean; file: boolean; checks: string[]; ok: boolean;
};
export type Data = { space: SpaceTheme; canAct: boolean; invoices: Inv[] };
const money = (n: number) => "£" + n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function TwsInvoicesView({ initial }: { initial: Data }) {
  const [d, setD] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [back, setBack] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [show, setShow] = useState<"todo" | "all">("todo");
  const base = `/spaces/${d.space.slug}`;

  async function act(id: number, action: "approve" | "send_back", n?: string) {
    setBusy(true);
    try {
      const r = await fetch(`/api/spaces/${d.space.slug}/tws-invoices`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action, note: n }) });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) return alertDialog(x.error ?? "That didn't work");
      setD({ ...d, invoices: x.invoices }); setBack(null); setNote("");
    } finally { setBusy(false); }
  }
  const list = d.invoices.filter(i => show === "all" || (!i.paid && i.approval !== "approved"));

  return (
    <>
      <header style={pageHeader} className="px-4 sm:px-10 pt-5 pb-6 flex flex-col gap-2">
        <div className="text-[13px]" style={muted}><Link href={base} style={{ color: "var(--tws-accent-ink)" }}>{d.space.name}</Link> › Freelancer invoices</div>
        <h1 style={{ margin: 0, fontSize: 30, lineHeight: "36px", fontWeight: 800 }}>Freelancer invoices</h1>
        <span className="text-sm" style={muted}>Invoices TWS freelancers send TWS, checked against their booking and TWS PO. No PO means it goes back to them. A workshop manager approves; then Finance pays it. PSG&apos;s invoices aren&apos;t here.</span>
      </header>
      <div className="px-4 sm:px-10 pt-6 pb-10 flex flex-col gap-4">
        <div className="flex gap-2" role="tablist" aria-label="Which invoices">
          {(["todo", "all"] as const).map(k => <button key={k} role="tab" aria-selected={show === k} type="button" style={show === k ? btnSolid : btnLine} onClick={() => setShow(k)}>{k === "todo" ? "To approve" : "All"}</button>)}
        </div>
        {list.length === 0 ? <p className="text-sm" style={muted}>{show === "todo" ? "Nothing waiting." : "No freelancer invoices yet."}</p> : (
          <ul className="m-0 p-0 list-none flex flex-col gap-3">{list.map(i => (
            <li key={i.id} style={card} className="flex flex-col gap-2">
              <div className="flex justify-between gap-3 flex-wrap items-baseline">
                <strong>{i.freelancer}{i.reference ? ` · ${i.reference}` : ""}</strong>
                <span className="font-semibold">{money(i.net)}{i.vat ? <span style={muted}> + VAT {money(i.vat)}</span> : null}</span>
              </div>
              <p className="text-sm m-0" style={muted}>Sent {date(i.sent)}{i.job ? <> · <Link href={`${base}/jobs/${i.job.id}`} style={{ color: "var(--tws-accent-ink)" }}>{i.job.label}</Link></> : ""}{i.days ? ` · ${i.days} confirmed day${i.days === 1 ? "" : "s"}` : ""}{i.po ? ` · ${i.po.number}: ${money(i.po.invoiced ?? 0)} of ${money(i.po.total ?? 0)} invoiced` : ""}</p>
              {i.checks.length > 0 && <p className="text-sm m-0 font-semibold" style={{ color: "var(--tws-bad-ink)" }}>{i.checks.join(" · ")}</p>}
              <p className="text-sm m-0">{i.paid ? "Paid" : i.approval === "approved" ? `Approved${i.approvedBy ? ` by ${i.approvedBy}` : ""}: Finance pays it` : "Waiting for a workshop manager"}</p>
              {d.canAct && !i.paid && i.approval !== "approved" && (back === i.id ? (
                <form className="flex gap-2 flex-wrap items-end" onSubmit={e => { e.preventDefault(); act(i.id, "send_back", note); }}>
                  <label className="flex-1 min-w-[220px] text-sm">Why it&apos;s going back (they&apos;re told)
                    <input style={input} value={note} onChange={e => setNote(e.target.value)} required maxLength={400} placeholder={i.po ? "" : "No TWS PO: invoice from the crew app against your TWS PO"} /></label>
                  <button type="submit" disabled={busy} style={btnSolid}>Send back</button>
                  <button type="button" disabled={busy} style={btnLine} onClick={() => setBack(null)}>Cancel</button>
                </form>
              ) : (
                <div className="flex gap-2 flex-wrap">
                  {i.po && <button type="button" disabled={busy} style={btnSolid} onClick={() => act(i.id, "approve")}>Approve</button>}
                  <button type="button" disabled={busy} style={btnLine} onClick={() => { setBack(i.id); setNote(i.po ? "" : "No TWS PO: please invoice from the crew app against your TWS PO"); }}>Send back</button>
                </div>
              ))}
            </li>
          ))}</ul>
        )}
      </div>
    </>
  );
}
