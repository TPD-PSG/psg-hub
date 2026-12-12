"use client";
// A TWS build's invoicing (12 Dec 2026, Toby): staged payments (the usual), fully upfront or billed after.
// Workshop managers set the payments and, once the build is confirmed, press Flag to invoice: all of them
// go to Finance together, who make and send them at the same time, each due on its own date.
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { fmtDate } from "@/lib/format";
import { card, h2, muted, link, btnSolid, input } from "@/lib/twsUi";

type Billing = "staged" | "upfront" | "after";
type Pay = { id?: number; label: string; amount: number | string; dueDate: string | null; flag?: { id: number; status: string; salesInvoice: { number: string | null } | null } | null };
type View = {
  billing: Billing; price: number | null; vatRate: number; terms: string | null; client: string | null; confirmed: boolean; delivered: boolean;
  payments: Pay[]; total: number; flagged: boolean; suggested: Pay[]; canManage: boolean;
};

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const field = "text-sm";
const fieldStyle = { ...input, width: "auto", padding: "6px 8px" } as const;
const solid = { ...btnSolid, padding: "8px 14px" } as const;
const BILLING: Record<Billing, string> = { staged: "Staged payments", upfront: "Fully upfront", after: "Billed after" };

export default function BillingPanel({ jobId }: { jobId: number }) {
  const [v, setV] = useState<View | null | "hidden">(null);
  const [billing, setBilling] = useState<Billing>("staged");
  const [rows, setRows] = useState<Pay[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const take = (d: View) => { setV(d); setBilling(d.billing); setRows(d.payments.length ? d.payments : []); setDirty(false); };
  const load = useCallback(async () => {
    const r = await fetch(`/api/jobs/${jobId}/billing`).catch(() => null);
    if (!r || r.status === 403 || r.status === 404) { setV("hidden"); return; }
    if (r.ok) take(await r.json());
  }, [jobId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads once; state is set after the fetch
  useEffect(() => { load(); }, [load]);

  async function send(method: string, body?: unknown) {
    setBusy(true);
    try {
      const r = await fetch(`/api/jobs/${jobId}/billing`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { await alertDialog(d.error ?? "That didn't work"); return false; }
      take(d);
      return true;
    } catch { await alertDialog("Couldn't reach the Hub. Check your connection and try again."); return false; }
    finally { setBusy(false); }
  }

  if (v === null || v === "hidden") return null;
  const edit = v.canManage;
  const total = Math.round(rows.reduce((s, r) => s + (Number(r.amount) || 0), 0) * 100) / 100;
  const off = v.price != null && rows.length > 0 && Math.abs(total - v.price) > 0.01;
  const anyDone = rows.some(r => r.flag?.status === "done");
  const set = (i: number, k: keyof Pay, val: string) => { setRows(rs => rs.map((r, j) => (j === i ? { ...r, [k]: val || (k === "dueDate" ? null : "") } : r))); setDirty(true); };
  const suggest = (b: Billing) => {
    if (v.price == null) return;
    const s = b === v.billing ? v.suggested : null;
    setRows(s ?? [{ label: b === "upfront" ? "Full payment, in advance" : b === "after" ? "Full payment, after delivery" : "Stage payment 1 of 2 (50%)", amount: b === "staged" ? Math.round(v.price * 50) / 100 : v.price, dueDate: null },
      ...(b === "staged" ? [{ label: "Stage payment 2 of 2 (50%)", amount: Math.round((v.price - Math.round(v.price * 50) / 100) * 100) / 100, dueDate: null }] : [])]);
  };
  const save = () => send("PUT", { billing, payments: rows.map(r => ({ id: r.id, label: r.label, amount: Number(r.amount), dueDate: r.dueDate })) });

  return (
    <section className="flex flex-col gap-3" style={card} aria-label="Invoicing">
      <div className="flex items-baseline justify-between gap-3 flex-wrap">
        <h2 style={h2}>Invoicing</h2>
        <p className="text-xs" style={muted}>{v.price != null ? `Build price ${gbp(v.price)} + VAT` : "No price yet: accept its quote or give it an agreed price"}{v.terms ? ` · quote terms ${v.terms}` : ""}</p>
      </div>

      <div className="flex gap-1 flex-wrap" role="radiogroup" aria-label="How it's billed">
        {(Object.keys(BILLING) as Billing[]).map(b => (
          <button key={b} type="button" role="radio" aria-checked={billing === b} disabled={!edit || v.flagged}
            onClick={() => { setBilling(b); setDirty(true); if (!rows.length || !rows.some(r => r.id)) suggest(b); }}
            className="px-3 py-1 rounded text-xs" style={{ background: billing === b ? "var(--tws-char)" : "var(--tws-ground)", color: billing === b ? "var(--tws-on-char, #fff)" : "var(--tws-ink)", fontWeight: 600 }}>
            {BILLING[b]}
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <p className="text-xs" style={muted}>
          No payments set yet.{edit && v.price != null && <> <button type="button" style={link} onClick={() => { suggest(billing); setDirty(true); }}>Set them up from the quote</button></>}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((r, i) => {
            const locked = !edit || r.flag?.status === "done";
            return (
              <li key={r.id ?? `n${i}`} className="flex gap-2 flex-wrap items-center">
                <input aria-label="Payment" className="text-sm flex-1 min-w-[12rem]" style={fieldStyle} value={r.label} disabled={locked} maxLength={120} onChange={e => set(i, "label", e.target.value)} />
                <input aria-label="Amount ex VAT" className="text-sm w-28" style={fieldStyle} inputMode="decimal" value={r.amount} disabled={locked} onChange={e => set(i, "amount", e.target.value)} />
                <input aria-label="Due date" type="date" className={field} style={fieldStyle} value={r.dueDate ?? ""} disabled={locked} onChange={e => set(i, "dueDate", e.target.value)} />
                {r.flag && <span className="text-xs" style={muted}>{r.flag.status === "done" ? `Invoiced${r.flag.salesInvoice?.number ? ` ${r.flag.salesInvoice.number}` : ""}` : "With Finance"}</span>}
                {!locked && <button type="button" className="text-xs underline" style={muted} onClick={() => { setRows(rs => rs.filter((_, j) => j !== i)); setDirty(true); }}>Remove</button>}
              </li>
            );
          })}
        </ul>
      )}
      {rows.length > 0 && (
        <p className="text-xs" style={off ? { color: "var(--tws-warn, #b45309)", fontWeight: 600 } : muted}>
          Payments come to {gbp(total)} + VAT{off && v.price != null ? `, but the build is ${gbp(v.price)}. Make them add up.` : "."}
          {!v.flagged && billing === "staged" && " Staged invoices are made and sent together, each due on its own date."}
        </p>
      )}

      {edit && (
        <div className="flex gap-2 flex-wrap items-center">
          {rows.length > 0 && !anyDone && <button type="button" className="text-xs underline" style={muted} onClick={() => { setRows(rs => [...rs, { label: `Stage payment ${rs.length + 1}`, amount: "", dueDate: null }]); setDirty(true); }}>+ Add a payment</button>}
          {dirty && <button type="button" disabled={busy} onClick={save} style={solid}>Save</button>}
          {!dirty && rows.length > 0 && !v.flagged && (
            v.confirmed
              ? <button type="button" disabled={busy} onClick={async () => { if (await confirmDialog(`Send ${rows.length === 1 ? "this invoice" : `all ${rows.length} invoices`} for ${v.client ?? "the client"} to Finance now?`)) await send("POST"); }}
                  style={solid}>Flag to invoice</button>
              : <span className="text-xs" style={muted}>You can flag it to invoice once Confirmation is done.</span>
          )}
          {v.flagged && !dirty && (
            <>
              <span className="text-xs" style={muted}>Flagged to Finance.</span>
              {!anyDone && rows.some(r => r.flag?.status === "open") && (
                <button type="button" disabled={busy} className="text-xs underline" style={muted} onClick={async () => { if (await confirmDialog("Take these invoices back from Finance?")) await send("DELETE"); }}>Take it back</button>
              )}
            </>
          )}
        </div>
      )}
      {!edit && <p className="text-xs" style={muted}>Only workshop managers can change the payments or flag the build to invoice.</p>}
      {v.billing === "after" && !v.flagged && v.confirmed && !v.delivered && <p className="text-xs" style={muted}>Billed after: the workshop managers are reminded to flag it once Delivery is done.</p>}
      {rows.some(r => r.dueDate) && <p className="text-xs" style={muted}>Due: {rows.filter(r => r.dueDate).map(r => fmtDate(r.dueDate!)).join(" · ")}</p>}
    </section>
  );
}
