"use client";
// Finance → Rentals & Crew (3 Dec 2026): what the rentals spaces have flagged. Hires ready to
// invoice, and crew and sub-hires ready to pay. Finance does each one in Sage, then ticks it off
// here with the Sage reference (the rentals team sees it's done).
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { alertDialog } from "@/components/Dialogs";
import { fmtDate } from "@/lib/format";
import { inp, inpStyle } from "./financeTypes";

type Flag = {
  id: number; kind: "invoice" | "crew_pay" | "subhire" | "repair" | "cost"; status: "open" | "done"; party: string; description: string; netAmount: number; vatAmount: number;
  dueDate: string | null; details: string | null; reference: string | null; notes: string | null; flaggedAt: string; doneAt: string | null;
  entity: { id: number; name: string; slug: string }; hire: { id: number; number: string; title: string } | null;
  flaggedBy: { name: string } | null; doneBy: { name: string } | null;
};

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const KIND = { invoice: "Invoice", crew_pay: "Crew pay", subhire: "Sub-hire", repair: "Repair", cost: "Travel and stay" } as const;
const muted = { color: "var(--psg-muted)" } as const;

export default function RentalsFlagsTab() {
  const [flags, setFlags] = useState<Flag[] | null>(null);
  const [show, setShow] = useState<"open" | "done">("open");
  const [refs, setRefs] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const load = useCallback(async () => {
    const r = await fetch("/api/finance/rentals-flags");
    setFlags(r.ok ? await r.json() : []);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads when the tab is opened; state is set after the fetch
  useEffect(() => { load(); }, [load]);

  async function patch(f: Flag, body: Record<string, unknown>) {
    setBusy(f.id);
    try {
      const r = await fetch(`/api/finance/rentals-flags/${f.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { await alertDialog(j.error ?? "That didn't work. Try again."); return; }
      setFlags(fs => (fs ?? []).map(x => (x.id === f.id ? j : x)));
    } finally { setBusy(null); }
  }

  if (!flags) return <p className="text-sm" style={muted}>Loading…</p>;
  const shown = flags.filter(f => f.status === show);
  const open = flags.filter(f => f.status === "open");
  const toInvoice = shown.filter(f => f.kind === "invoice"), toPay = shown.filter(f => f.kind !== "invoice");
  const sum = (fs: Flag[]) => fs.reduce((s, f) => s + f.netAmount + f.vatAmount, 0);

  const row = (f: Flag) => (
    <li key={f.id} className="rounded-lg border p-3 flex flex-col gap-2" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "var(--psg-card-bg)" }}>
      <div className="flex gap-3 flex-wrap items-baseline justify-between">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">{f.party} <span className="font-normal text-xs" style={muted}>· {KIND[f.kind]}</span></p>
          <p className="text-sm" style={{ color: "var(--psg-text, #e5e7eb)" }}>{f.description}</p>
        </div>
        <div className="text-right">
          <p className="text-sm font-semibold text-white">{gbp(f.netAmount)}{f.vatAmount ? <span className="font-normal text-xs" style={muted}> + {gbp(f.vatAmount)} VAT</span> : null}</p>
          {f.dueDate && <p className="text-xs" style={muted}>Due {fmtDate(f.dueDate)}</p>}
        </div>
      </div>
      {f.details && <p className="text-xs whitespace-pre-line" style={muted}>{f.details}</p>}
      <p className="text-xs" style={muted}>
        {f.entity.name} · {f.hire ? <Link href={`/spaces/${f.entity.slug}/hires?hire=${f.hire.id}`} className="underline">{f.hire.number}</Link> : <Link href={`/spaces/${f.entity.slug}/repairs`} className="underline">Repairs</Link>} · flagged {fmtDate(f.flaggedAt)}{f.flaggedBy ? ` by ${f.flaggedBy.name}` : ""}
        {f.status === "done" && <> · done {f.doneAt ? fmtDate(f.doneAt) : ""}{f.doneBy ? ` by ${f.doneBy.name}` : ""}{f.reference ? ` · ref ${f.reference}` : ""}</>}
      </p>
      {f.status === "open" ? (
        <div className="flex gap-2 flex-wrap items-center">
          <label className="sr-only" htmlFor={`ref-${f.id}`}>Sage reference</label>
          <input id={`ref-${f.id}`} className={inp} style={{ ...inpStyle, width: 200 }} maxLength={100} placeholder={f.kind === "invoice" ? "Sage invoice no. (optional)" : "Payment ref (optional)"}
            value={refs[f.id] ?? ""} onChange={e => setRefs(r => ({ ...r, [f.id]: e.target.value }))} />
          <button type="button" disabled={busy === f.id} onClick={() => patch(f, { status: "done", reference: refs[f.id] ?? "" })}
            className="text-sm px-3 py-1.5 rounded font-medium text-white hover:opacity-90" style={{ backgroundColor: "var(--psg-blue)" }}>
            {f.kind === "invoice" ? "Mark invoiced" : "Mark paid"}
          </button>
        </div>
      ) : (
        <button type="button" disabled={busy === f.id} onClick={() => patch(f, { status: "open" })} className="self-start text-xs underline" style={muted}>Open it again</button>
      )}
    </li>
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <p className="text-sm font-semibold text-white">Flagged by Rentals &amp; Crew</p>
          <p className="text-xs mt-0.5" style={muted}>
            {open.filter(f => f.kind === "invoice").length} to invoice ({gbp(sum(open.filter(f => f.kind === "invoice")))}) · {open.filter(f => f.kind !== "invoice").length} to pay ({gbp(sum(open.filter(f => f.kind !== "invoice")))}). Do them in Sage, then tick them off here.
          </p>
        </div>
        <div className="flex gap-1">
          {(["open", "done"] as const).map(s => (
            <button key={s} type="button" onClick={() => setShow(s)} className="px-3 py-1 rounded text-xs" style={{ backgroundColor: show === s ? "rgba(255,255,255,0.1)" : "transparent", color: "var(--psg-muted)" }}>{s === "open" ? "To do" : "Done"}</button>
          ))}
        </div>
      </div>
      <section className="space-y-2" aria-label="To invoice">
        <h2 className="text-sm font-semibold text-white">To invoice <span className="font-normal" style={muted}>· {toInvoice.length}</span></h2>
        {toInvoice.length ? <ul className="space-y-2">{toInvoice.map(row)}</ul> : <p className="text-xs" style={muted}>Nothing here.</p>}
      </section>
      <section className="space-y-2" aria-label="To pay">
        <h2 className="text-sm font-semibold text-white">To pay <span className="font-normal" style={muted}>· {toPay.length}</span></h2>
        {toPay.length ? <ul className="space-y-2">{toPay.map(row)}</ul> : <p className="text-xs" style={muted}>Nothing here.</p>}
      </section>
    </div>
  );
}
