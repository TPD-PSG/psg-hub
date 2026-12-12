"use client";
// Finance › Money in › Production expenses (12 Dec 2026, Toby): each show's costs PSG has paid (PSG expenses,
// rechargeable haulage, approved staff claims), to recharge to the client at cost. Everything is ticked; untick
// a cost to keep it for later, or "Don't recharge" to leave it out for good. "Make the invoice" makes one draft
// sales invoice for the show, a line per cost, coded 4906. Drafts are finished and sent from Sales invoices.
import { useEffect, useState } from "react";
import Link from "next/link";
import { alertDialog } from "@/components/Dialogs";
import { fmtDate } from "@/lib/format";

type Kind = "psg" | "haulage" | "claim";
type Item = { kind: Kind; id: number; date: string | null; description: string; supplier: string | null; amount: number; state: "ready" | "invoiced" | "outside" | "left_out" | "not_ready"; why: string | null; invoice: { id: number; number: string | null; status: string } | null };
type Show = { id: number; name: string; client: { id: number; name: string } | null; entity: string | null; items: Item[]; ready: number; readyTotal: number; notReady: number };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const gbp = (n: number) => new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(n);
const KIND: Record<Kind, string> = { psg: "PSG expense", haulage: "Haulage", claim: "Expense claim" };
const key = (x: Item) => `${x.kind}:${x.id}`;

export default function RechargeTab() {
  const [d, setD] = useState<{ shows: Show[]; viewOnly: boolean } | null>(null);
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [off, setOff] = useState<Set<string>>(new Set()); // unticked for this invoice only
  const [showDone, setShowDone] = useState<Set<number>>(new Set());
  const [showOthers, setShowOthers] = useState(false);
  const reload = () => setTick(t => t + 1);
  useEffect(() => {
    let live = true;
    fetch("/api/finance/recharges", { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(j => { if (live && j) setD(j); }).catch(() => {});
    return () => { live = false; };
  }, [tick]);

  async function post(body: object, done?: (j: { costs?: number }) => string | null) {
    setBusy(true);
    let r: Response;
    try { r = await fetch("/api/finance/recharges", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); }
    catch { setBusy(false); return alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
    setBusy(false);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) await alertDialog(j.error ?? "That didn't work");
    else { const m = done?.(j); if (m) await alertDialog(m); }
    reload();
  }

  if (!d) return <p className="text-sm" style={muted}>Loading…</p>;
  const edit = !d.viewOnly;
  const waiting = d.shows.filter(s => s.ready || s.notReady);
  const rest = d.shows.filter(s => !s.ready && !s.notReady);

  const status = (x: Item) => {
    if (x.state === "invoiced" && x.invoice) return <Link href={`/finance?tab=sales&q=${encodeURIComponent(x.invoice.number ?? "")}`} className="hover:underline" style={{ color: x.invoice.status === "paid" ? "#4ade80" : "#fbbf24" }}>{x.invoice.status === "paid" ? `Paid · ${x.invoice.number ?? ""}` : x.invoice.number ? `Invoiced · ${x.invoice.number}` : "Draft invoice"}</Link>;
    if (x.state === "outside") return <span style={muted}>Invoiced outside the Hub</span>;
    if (x.state === "left_out") return <span style={muted}>Not recharged</span>;
    if (x.state === "not_ready") return <span style={{ color: "#fbbf24" }}>{x.why}</span>;
    return <span className="text-white">To recharge</span>;
  };

  const showCard = (s: Show) => {
    const open = showDone.has(s.id);
    const ready = s.items.filter(x => x.state === "ready");
    const chosen = ready.filter(x => !off.has(key(x)));
    const total = chosen.reduce((t, x) => t + x.amount, 0);
    const rows = s.items.filter(x => open || x.state === "ready" || x.state === "not_ready");
    const hidden = s.items.length - rows.length;
    return (
      <section key={s.id} className="rounded-lg border p-4 space-y-3" style={card} aria-label={s.name}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <Link href={`/productions/${s.id}?section=budget`} className="font-semibold text-white hover:underline">{s.name}</Link>
            <span className="text-xs ml-2" style={muted}>{s.client?.name ?? "No client yet"}{s.entity ? ` · ${s.entity}` : ""}</span>
          </div>
          {hidden > 0 || open ? <button type="button" onClick={() => setShowDone(v => { const n = new Set(v); if (n.has(s.id)) n.delete(s.id); else n.add(s.id); return n; })} className="text-xs text-blue-400">{open ? "Hide invoiced and left out" : `Show invoiced and left out (${hidden})`}</button> : null}
        </div>
        {rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" style={{ minWidth: 640 }}>
              <thead><tr style={muted}><th className="w-6" /><th className="text-left font-medium py-1">Date</th><th className="text-left font-medium py-1">Cost</th><th className="text-left font-medium py-1">Supplier</th><th className="text-right font-medium py-1">Net</th><th className="text-left font-medium py-1 pl-4">Status</th><th /></tr></thead>
              <tbody>
                {rows.map(x => (
                  <tr key={key(x)} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                    <td className="py-1.5">{x.state === "ready" && <input type="checkbox" aria-label={`Recharge ${x.description}`} disabled={!edit || busy} checked={!off.has(key(x))} onChange={e => setOff(v => { const n = new Set(v); if (e.target.checked) n.delete(key(x)); else n.add(key(x)); return n; })} />}</td>
                    <td className="py-1.5 whitespace-nowrap" style={muted}>{x.date ? fmtDate(x.date) : "—"}</td>
                    <td className="py-1.5 text-white"><span className="text-xs mr-1.5" style={muted}>{KIND[x.kind]}</span>{x.description}</td>
                    <td className="py-1.5" style={muted}>{x.supplier ?? "—"}</td>
                    <td className="py-1.5 text-right text-white tabular-nums">{x.amount ? gbp(x.amount) : "—"}</td>
                    <td className="py-1.5 pl-4 text-xs">{status(x)}</td>
                    <td className="py-1.5 text-right text-xs whitespace-nowrap">
                      {edit && (x.state === "ready" || x.state === "not_ready") && <button type="button" disabled={busy} onClick={() => post({ action: "recharge", productionId: s.id, key: key(x), recharge: false })} className="text-red-400 hover:text-red-300" title={x.kind === "haulage" ? "Unticks Rechargeable to client on the movement" : "PSG absorbs this cost"}>Don&apos;t recharge</button>}
                      {edit && x.state === "left_out" && <button type="button" disabled={busy} onClick={() => post({ action: "recharge", productionId: s.id, key: key(x), recharge: true })} className="text-blue-400">Recharge after all</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {edit && ready.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={busy || !chosen.length || !s.client} onClick={() => post({ action: "invoice", productionId: s.id, keys: chosen.map(key) }, j => { setOff(new Set()); return `Draft invoice made with ${j.costs} cost${j.costs === 1 ? "" : "s"}. Finish and send it from Sales invoices.`; })} className="px-3 py-1.5 rounded text-sm font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>
              Make the invoice ({chosen.length} · {gbp(total)} + VAT)
            </button>
            {!s.client && <span className="text-xs" style={{ color: "#fbbf24" }}>Give the production its client first</span>}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="space-y-4">
      <p className="text-sm max-w-3xl" style={muted}>
        Costs PSG has paid on a show, to recharge to the client at cost: <b className="text-white">PSG expenses</b> from the show&apos;s Budget tab (what&apos;s been spent), <b className="text-white">haulage</b> ticked rechargeable (once its actual cost is in) and <b className="text-white">expense claims</b> linked to the show (once approved). Untick a cost to keep it for a later invoice, or press <b className="text-white">Don&apos;t recharge</b> if PSG is paying for it. <b className="text-white">Make the invoice</b> makes one draft sales invoice for the show, a line per cost, coded 4906 with VAT at 20%. Finish and send it from <b className="text-white">Sales invoices</b>; deleting or voiding the draft puts its costs back here.
      </p>
      {!waiting.length && <p className="text-sm" style={muted}>Nothing to recharge right now.</p>}
      {waiting.map(showCard)}
      {rest.length > 0 && (
        <div>
          <button type="button" onClick={() => setShowOthers(v => !v)} className="text-sm text-blue-400">{showOthers ? "Hide" : "Show"} shows with everything recharged ({rest.length})</button>
          {showOthers && <div className="space-y-4 mt-3">{rest.map(showCard)}</div>}
        </div>
      )}
    </div>
  );
}
