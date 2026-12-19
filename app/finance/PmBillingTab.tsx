"use client";
// Finance › Production Management (12 Dec 2026, Toby): each show's PM fee stages and retainer months still to
// invoice. A show's stages are usually invoiced together: "Make the invoices" makes a draft for each one
// still to do, due on its milestone. A retainer is billed monthly, a line per playing week; weeks with no
// performances aren't charged unless Finance tick them. Drafts are finished and sent from Sales invoices.
import { useEffect, useState } from "react";
import Link from "next/link";
import { alertDialog } from "@/components/Dialogs";
import PmFeePanel from "@/components/PmFeePanel";
import { fmtDate } from "@/lib/format";
import { weekName } from "@/lib/pmBillingCore";

type Inv = { id: number; number: string | null; status: string } | null;
type Stage = { id: number; kind: string; later?: boolean; label: string; amount: number; due: string | null; milestoneLabel: string | null; offsetDays: number; invoice: Inv; byHand: boolean; paidAt: string | null };
type Week = { start: string; performances: number; charge: boolean; chosen: boolean };
type Show = {
  id: number; name: string; client: { id: number; name: string } | null; entity: string | null; pmFee: number | null; retainerWeekly: number | null;
  event: { id: number; feeType: string | null; fee: number | null; feeWeekly: number | null; feeEvery: number | null } | null; // events stage 1.3
  stages: Stage[]; toInvoice: number; months: { month: string; label: string; amount: number; weeks: Week[] }[];
  billed: { month: string; label: string; invoice: Inv }[]; upcomingWeeks: number;
};

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const gbp = (n: number) => new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(n);
const invText = (i: Inv) => (!i ? "" : i.status === "paid" ? `Paid · ${i.number ?? ""}` : i.number ? `Invoiced · ${i.number}` : "Draft invoice");

export default function PmBillingTab() {
  const [d, setD] = useState<{ shows: Show[]; others: { id: number; name: string }[]; viewOnly: boolean } | null>(null);
  const [adding, setAdding] = useState<number | "pick" | null>(null);
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [showDone, setShowDone] = useState(false);
  const reload = () => setTick(t => t + 1);
  useEffect(() => {
    let live = true;
    fetch("/api/finance/pm-billing", { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(j => { if (live && j) setD(j); }).catch(() => {});
    return () => { live = false; };
  }, [tick]);

  async function post(body: object, done?: (j: { made?: number }) => string | null) {
    setBusy(true);
    let r: Response;
    try { r = await fetch("/api/finance/pm-billing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); }
    catch { setBusy(false); return alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
    setBusy(false);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) await alertDialog(j.error ?? "That didn't work");
    else { const m = done?.(j); if (m) await alertDialog(m); }
    reload();
  }

  if (!d) return <p className="text-sm" style={muted}>Loading…</p>;
  const edit = !d.viewOnly;
  const waiting = d.shows.filter(s => s.toInvoice || s.months.length);
  const rest = d.shows.filter(s => !s.toInvoice && !s.months.length);

  const showCard = (s: Show) => {
    // A weekly event management fee is raised as it falls due (events stage 1.3): the next two weeks' only
    const later = (x: Stage) => !!x.later;
    const todo = s.stages.filter(x => !x.invoice && !x.byHand && !later(x));
    const waitingLater = s.stages.filter(x => !x.invoice && !x.byHand && later(x)).length;
    return (
      <section key={s.id} className="rounded-lg border p-4 space-y-3" style={card} aria-label={s.name}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <Link href={s.event ? `/events/${s.event.id}` : `/productions/${s.id}?section=budget`} className="font-semibold text-white hover:underline">{s.name}</Link>
            {s.event && <span className="text-xs ml-2 px-1.5 py-0.5 rounded" style={{ background: "rgba(96,165,250,0.15)", color: "#93c5fd" }}>Event</span>}
            <span className="text-xs ml-2" style={muted}>{s.client?.name ?? "No client yet"}{s.entity ? ` · ${s.entity}` : ""}{s.pmFee != null ? ` · fee ${gbp(s.pmFee)}` : ""}{s.retainerWeekly ? ` · retainer ${gbp(s.retainerWeekly)} a playing week` : ""}{s.event?.feeType === "set" && s.event.fee != null ? ` · event management ${gbp(s.event.fee)}` : ""}{s.event?.feeType === "weekly" && s.event.feeWeekly ? ` · event management ${gbp(s.event.feeWeekly)} a week, invoiced every ${s.event.feeEvery ?? 2} weeks` : ""}</span>
          </div>
          <button type="button" onClick={() => setOpen(open === s.id ? null : s.id)} className="text-xs text-blue-400">{open === s.id ? "Close" : edit ? "Set up the fee" : "The fee"}</button>
        </div>

        {s.stages.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" style={{ minWidth: 520 }}>
              <thead><tr style={muted}><th className="text-left font-medium py-1">Stage</th><th className="text-right font-medium py-1">Amount</th><th className="text-left font-medium py-1 pl-4">Payable</th><th className="text-left font-medium py-1">Due</th><th className="text-left font-medium py-1">Invoice</th></tr></thead>
              <tbody>
                {s.stages.map(x => (
                  <tr key={x.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                    <td className="py-1.5 text-white">{x.kind === "event" && <span className="text-xs mr-1.5" style={{ color: "#93c5fd" }}>Event management ·</span>}{x.label}</td>
                    <td className="py-1.5 text-right text-white tabular-nums">{gbp(x.amount)}</td>
                    <td className="py-1.5 pl-4" style={muted}>{x.milestoneLabel ? (x.offsetDays ? `${Math.abs(x.offsetDays)} days ${x.offsetDays < 0 ? "before" : "after"} ${x.milestoneLabel.toLowerCase()}` : x.milestoneLabel) : "On a date"}</td>
                    <td className="py-1.5" style={muted}>{x.due ? fmtDate(x.due) : <span style={{ color: "#fbbf24" }}>No date yet</span>}</td>
                    <td className="py-1.5" style={x.invoice ? { color: x.invoice.status === "paid" ? "#4ade80" : "#fbbf24" } : muted}>
                      {x.invoice ? <Link href={`/finance?tab=sales&q=${encodeURIComponent(x.invoice.number ?? s.name)}`} className="hover:underline">{invText(x.invoice)}</Link> : x.byHand ? (x.paidAt ? "Paid (outside the Hub)" : "Invoiced outside the Hub") : "To invoice"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {edit && todo.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={busy} onClick={() => post({ action: "stages", productionId: s.id, stageIds: todo.map(x => x.id) }, j => `${j.made} draft invoice${j.made === 1 ? "" : "s"} made, each due on its stage's date. Finish and send them from Sales invoices.`)} className="px-3 py-1.5 rounded text-sm font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>
              Make the invoice{todo.length === 1 ? "" : `s (${todo.length})`}
            </button>
            {!s.client && <span className="text-xs" style={{ color: "#fbbf24" }}>Give the production its client first</span>}
            {waitingLater > 0 && <span className="text-xs" style={muted}>{waitingLater} more weekly event fee invoice{waitingLater === 1 ? "" : "s"} to raise as {waitingLater === 1 ? "it falls" : "they fall"} due</span>}
          </div>
        )}

        {s.retainerWeekly ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-medium text-white">Retainer</h4>
              {edit && s.months.length > 1 && (
                <button type="button" disabled={busy || !s.months.some(m => m.amount)} onClick={() => post({ action: "retainer", productionId: s.id, month: "all" }, () => `One draft invoice made for all ${s.months.length} months, a line per week. Finish and send it from Sales invoices.`)} className="px-3 py-1 rounded text-xs font-medium border text-white disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)" }} title="Instead of one invoice a month">
                  Or one invoice for all {s.months.length} months · {gbp(s.months.reduce((t, m) => t + m.amount, 0))}
                </button>
              )}
            </div>
            </div>
            {s.months.map(m => (
              <div key={m.month} className="rounded border p-3 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-white text-sm">{m.label} · <b className="tabular-nums">{gbp(m.amount)}</b> <span className="text-xs" style={muted}>({m.weeks.filter(w => w.charge).length} week{m.weeks.filter(w => w.charge).length === 1 ? "" : "s"})</span></span>
                  {edit && <button type="button" disabled={busy || !m.amount} onClick={() => post({ action: "retainer", productionId: s.id, month: m.month }, () => `Draft invoice made for ${m.label}. Finish and send it from Sales invoices.`)} className="px-3 py-1 rounded text-xs font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Make the invoice</button>}
                </div>
                <ul className="flex flex-wrap gap-2 text-xs">
                  {m.weeks.map(w => (
                    <li key={w.start}>
                      <label className="flex items-center gap-1.5 rounded border px-2 py-1" style={{ borderColor: "var(--psg-card-border)", color: w.charge ? "#fff" : "var(--psg-muted)" }} title={w.performances ? `${w.performances} performance day${w.performances === 1 ? "" : "s"}` : "No performances this week"}>
                        <input type="checkbox" disabled={!edit || busy} checked={w.charge} onChange={e => post({ action: "week", productionId: s.id, weekStart: w.start, charge: e.target.checked })} />
                        w/c {weekName(w.start)}{w.performances ? "" : " · no shows"}
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {!s.months.length && <p className="text-xs" style={muted}>Nothing to bill yet{s.upcomingWeeks ? `: ${s.upcomingWeeks} playing week${s.upcomingWeeks === 1 ? "" : "s"} to come` : ": no playing weeks found (check the performance schedule or tour dates)"}.</p>}
            {s.billed.length > 0 && <p className="text-xs" style={muted}>Billed: {s.billed.map((b, i) => <span key={b.month}>{i ? ", " : ""}{b.label} {b.invoice && <Link href={`/finance?tab=sales&q=${encodeURIComponent(b.invoice.number ?? s.name)}`} className="underline">({invText(b.invoice)})</Link>}</span>)}</p>}
          </div>
        ) : null}

        {open === s.id && <PmFeePanel productionId={s.id} onSaved={reload} />}
      </section>
    );
  };

  return (
    <div className="space-y-4">
      <p className="text-sm max-w-3xl" style={muted}>
        Production management fees and retainers to invoice. Set a show&apos;s fee up from its contract: one payment or several, each payable on a milestone (fit-up, first preview, opening…) so its date follows the show, plus a weekly retainer if it has one. <b className="text-white">Make the invoices</b> makes a draft sales invoice for each stage, due on its date; a retainer is one invoice a month, or several months on one invoice when you choose, with a line per playing week and where the show was that week (weeks with no performances aren&apos;t charged unless you tick them). Finish and send the drafts from <b className="text-white">Sales invoices</b>; invoiced and paid then show here and on the show.
      </p>
      {edit && (
        <div className="space-y-3">
          {adding === null && d.others.length > 0 && (
            <button type="button" onClick={() => setAdding("pick")} className="px-3 py-1.5 rounded text-sm font-medium text-white" style={{ backgroundColor: "var(--psg-blue)" }}>+ Add a show&apos;s fee</button>
          )}
          {adding !== null && (
            <div className="rounded-lg border p-4 space-y-3" style={card}>
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label htmlFor="pm-add-show" className="block text-xs mb-1" style={muted}>Show</label>
                  <select id="pm-add-show" className="rounded px-2 py-1.5 text-sm text-white border" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)", minWidth: "16rem" }}
                    value={adding === "pick" ? "" : String(adding)} onChange={e => setAdding(e.target.value ? Number(e.target.value) : "pick")}>
                    <option value="">Choose a show…</option>
                    {d.others.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <button type="button" onClick={() => setAdding(null)} className="text-xs" style={muted}>Cancel</button>
              </div>
              {typeof adding === "number" && <PmFeePanel key={adding} productionId={adding} startEditing onSaved={() => { setAdding(null); reload(); }} />}
            </div>
          )}
        </div>
      )}
      {!waiting.length && <p className="text-sm" style={muted}>Nothing to invoice right now.</p>}
      {waiting.map(showCard)}
      {rest.length > 0 && (
        <div>
          <button type="button" onClick={() => setShowDone(v => !v)} className="text-sm text-blue-400">{showDone ? "Hide" : "Show"} the other shows with a PM fee or retainer ({rest.length})</button>
          {showDone && <div className="space-y-4 mt-3">{rest.map(showCard)}</div>}
        </div>
      )}
    </div>
  );
}
