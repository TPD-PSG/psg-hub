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
  id: number; kind: "invoice" | "fees" | "crew_pay" | "subhire" | "repair" | "cost"; status: "open" | "done"; paidAt: string | null; party: string; description: string; netAmount: number; vatAmount: number;
  dueDate: string | null; details: string | null; reference: string | null; notes: string | null; flaggedAt: string; doneAt: string | null;
  entity: { id: number; name: string; slug: string }; hire: { id: number; number: string; title: string } | null;
  salesInvoice: { id: number; number: string | null; status: string } | null;
  flaggedBy: { name: string } | null; doneBy: { name: string } | null;
};

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const KIND = { invoice: "Invoice", fees: "Fees", crew_pay: "Crew pay", subhire: "Sub-hire", repair: "Repair", cost: "Travel and stay" } as const;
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
  const billing = (f: Flag) => f.kind === "invoice" || f.kind === "fees";
  const toInvoice = shown.filter(billing), toPay = shown.filter(f => !billing(f));
  // Fees invoiced before a crew job, not paid yet (12 Dec 2026): kept in front of Finance until they're paid
  const feesDue = flags.filter(f => f.kind === "fees" && f.status === "done" && !f.paidAt);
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
      {f.salesInvoice && (
        <p className="text-xs">
          <Link href={`/finance?tab=sales&q=${encodeURIComponent(f.hire?.number ?? "")}`} className="underline" style={{ color: "var(--psg-blue-light, #93c5fd)" }}>
            {f.salesInvoice.number ? `Sales invoice ${f.salesInvoice.number}` : "Draft sales invoice ready"}
          </Link>
          <span style={muted}>{f.salesInvoice.number ? "" : ` · in Finance › Sales as ${f.hire?.number ?? "the job number"}: check it and send it. Giving it a number ticks this off.`}</span>
        </p>
      )}
      {!f.salesInvoice && f.status === "open" && billing(f) && (
        <p className="text-xs"><button type="button" disabled={busy === f.id} onClick={() => patch(f, { draft: true })} className="underline" style={{ color: "var(--psg-blue-light, #93c5fd)" }}>Make the draft sales invoice</button>
          <span style={muted}> · one line for the job and one for its crew expenses; check, number and send it in Sales</span></p>
      )}
      {f.status === "open" ? (
        <div className="flex gap-2 flex-wrap items-center">
          <label className="sr-only" htmlFor={`ref-${f.id}`}>Sage reference</label>
          <input id={`ref-${f.id}`} className={inp} style={{ ...inpStyle, width: 200 }} maxLength={100} placeholder={billing(f) ? "Sage invoice no. (optional)" : "Payment ref (optional)"}
            value={refs[f.id] ?? ""} onChange={e => setRefs(r => ({ ...r, [f.id]: e.target.value }))} />
          <button type="button" disabled={busy === f.id} onClick={() => patch(f, { status: "done", reference: refs[f.id] ?? "" })}
            className="text-sm px-3 py-1.5 rounded font-medium text-white hover:opacity-90" style={{ backgroundColor: "var(--psg-blue)" }}>
            {billing(f) ? "Mark invoiced" : "Mark paid"}
          </button>
        </div>
      ) : (
        <div className="flex gap-3 flex-wrap items-center">
          {f.kind === "fees" && (f.paidAt
            ? <span className="text-xs" style={{ color: "var(--psg-ok, #4ade80)" }}>✓ Paid {fmtDate(f.paidAt)} <button type="button" disabled={busy === f.id} onClick={() => patch(f, { paid: false })} className="underline" style={muted}>Not paid after all</button></span>
            : <button type="button" disabled={busy === f.id} onClick={() => patch(f, { paid: true })} className="text-sm px-3 py-1.5 rounded font-medium text-white hover:opacity-90" style={{ backgroundColor: "var(--psg-blue)" }}>Mark paid</button>)}
          <button type="button" disabled={busy === f.id} onClick={() => patch(f, { status: "open" })} className="text-xs underline" style={muted}>Open it again</button>
        </div>
      )}
    </li>
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <p className="text-sm font-semibold text-white">Flagged by Rentals &amp; Crew</p>
          <p className="text-xs mt-0.5" style={muted}>
            {open.filter(billing).length} to invoice ({gbp(sum(open.filter(billing)))}) · {open.filter(f => !billing(f)).length} to pay ({gbp(sum(open.filter(f => !billing(f))))}){feesDue.length ? ` · ${feesDue.length} crew job fees not paid yet` : ""}. For each one to invoice, press Make the draft sales invoice, then check, number and send it in Sales (that ticks it off). Or do it in Sage and tick it off here.
          </p>
        </div>
        <div className="flex gap-1">
          {(["open", "done"] as const).map(s => (
            <button key={s} type="button" onClick={() => setShow(s)} className="px-3 py-1 rounded text-xs" style={{ backgroundColor: show === s ? "rgba(255,255,255,0.1)" : "transparent", color: "var(--psg-muted)" }}>{s === "open" ? "To do" : "Done"}</button>
          ))}
        </div>
      </div>
      {show === "open" && feesDue.length > 0 && (
        <section className="space-y-2" aria-label="Fees not paid yet">
          <h2 className="text-sm font-semibold text-white">Crew job fees not paid yet <span className="font-normal" style={muted}>· {feesDue.length}</span></h2>
          <p className="text-xs" style={muted}>Fees invoiced on their own, before the job or with expenses to follow. Press Mark paid when the money is in: the crew job and its booking show a warning until then.</p>
          <ul className="space-y-2">{feesDue.map(row)}</ul>
        </section>
      )}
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
