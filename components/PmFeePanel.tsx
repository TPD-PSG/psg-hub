"use client";

// The production's PM fee: its payment stages and any weekly retainer (Budget tab for PSG staff, and
// Finance › Production Management). Finance set it up (12 Dec 2026, Toby: "Finance does it all"); others see it.
// A stage is payable on a production milestone (its date follows the production's key dates) or on a date;
// a show can be one payment. Invoiced and paid come from the stage's invoice once Finance has made it.
// The Director forecast counts the stages as confirmed revenue.
import { useEffect, useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import { fmtDate } from "@/lib/format";
import { londonToday } from "@/lib/today";
import { stagePreset } from "@/lib/pmBillingCore";

type Inv = { id: number; number: string | null; status: string; sentAt: string | null; paidAt: string | null } | null;
type Stage = { id: number; label: string; amount: number; dueDate: string | null; invoicedAt: string | null; paidAt: string | null; milestone: string | null; milestoneLabel: string | null; offsetDays: number; invoice: Inv };
type Fee = { pmFee: number | null; retainerWeekly: number | null; stages: Stage[]; deal: { id: number; title: string } | null; canEdit: boolean; milestones: { key: string; label: string; date: string | null }[]; contract: { name: string; at: string | null } | null; readOn: boolean };
type Proposal = { pmFee: number | null; retainerWeekly: number | null; stages: { label: string; amount: number; milestone: string | null; offsetDays: number; dueDate: string | null; trigger: string | null }[]; warnings: string[] };
type Row = { id?: number; label: string; amount: string; when: string; offsetDays: string; dueDate: string; invoicedAt: string; paidAt: string; locked: boolean };

const inp = "w-full rounded px-2 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const gbp = (n: number) => new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(n);
const day = (s: string | null) => (s ? s.slice(0, 10) : "");
const muted = { color: "var(--psg-muted)" };
const isPaid = (s: Stage) => !!s.paidAt || s.invoice?.status === "paid";
const isInvoiced = (s: Stage) => !isPaid(s) && (!!s.invoicedAt || (!!s.invoice && s.invoice.status !== "draft"));
const whenText = (s: Stage) => !s.milestoneLabel ? "On a date" : s.offsetDays ? `${Math.abs(s.offsetDays)} days ${s.offsetDays < 0 ? "before" : "after"} ${s.milestoneLabel.toLowerCase()}` : `On ${s.milestoneLabel.toLowerCase()}`;

export default function PmFeePanel({ productionId, onSaved, startEditing }: { productionId: number; startDate?: string | null; onSaved?: () => void; startEditing?: boolean }) {
  const [fee, setFee] = useState<Fee | null>(null);
  const [failed, setFailed] = useState(false);
  const [edit, setEdit] = useState<{ pmFee: string; retainer: string; rows: Row[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  // What the Hub read from the contract, shown above the editor until saved (12 Dec 2026)
  const [read, setRead] = useState<{ warnings: string[]; notes: string | null; error: string | null } | null>(null);

  useEffect(() => {
    fetch(`/api/productions/${productionId}/fee`)
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then((f: Fee) => {
        setFee(f);
        // Opened from + Add a show's fee: straight into the editor
        if (startEditing && f.canEdit) setEdit({ pmFee: f.pmFee != null ? String(f.pmFee) : "", retainer: f.retainerWeekly != null ? String(f.retainerWeekly) : "", rows: [] });
      })
      .catch(() => setFailed(true));
  }, [productionId, startEditing]);

  if (failed || !fee) return null; // not staff, or no budget access: the panel just isn't shown

  const total = fee.stages.reduce((s, x) => s + x.amount, 0);
  const paid = fee.stages.filter(isPaid).reduce((s, x) => s + x.amount, 0);
  const invoiced = fee.stages.filter(isInvoiced).reduce((s, x) => s + x.amount, 0);
  const mDate = (k: string) => fee.milestones.find(m => m.key === k)?.date ?? null;

  const toRow = (s: Stage): Row => ({ id: s.id, label: s.label, amount: String(s.amount), when: s.milestone ?? "", offsetDays: s.offsetDays ? String(s.offsetDays) : "", dueDate: day(s.dueDate), invoicedAt: day(s.invoicedAt), paidAt: day(s.paidAt), locked: !!s.invoice });
  const blank = (label = "", amount = "", when = ""): Row => ({ label, amount, when, offsetDays: "", dueDate: "", invoicedAt: "", paidAt: "", locked: false });
  function startEdit() {
    setEdit({ pmFee: fee!.pmFee != null ? String(fee!.pmFee) : "", retainer: fee!.retainerWeekly != null ? String(fee!.retainerWeekly) : "", rows: fee!.stages.map(toRow) });
  }
  const setRow = (i: number, patch: Partial<Row>) => setEdit(e => e && { ...e, rows: e.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  function preset(kind: "one" | "three") {
    if (!edit) return;
    const keep = edit.rows.filter(r => r.locked);
    if (keep.length) { void alertDialog("Some stages are already invoiced: add or change the others by hand."); return; }
    setEdit({ ...edit, rows: stagePreset(kind, Number(edit.pmFee) || 0).map(s => blank(s.label, String(s.amount), s.milestone ?? "")) });
  }

  // Upload the PM contract: it's kept with the fee and read into the editor for Finance to check
  async function upload(file: File) {
    setReading(true);
    const form = new FormData();
    form.append("file", file);
    let r: Response;
    try { r = await fetch(`/api/productions/${productionId}/fee/contract`, { method: "POST", body: form }); }
    catch { setReading(false); return alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
    setReading(false);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return alertDialog(j.error ?? "Couldn't upload the contract");
    setFee(f => f && { ...f, contract: j.contract });
    const p = j.proposal as Proposal | undefined;
    const base = edit ?? { pmFee: fee!.pmFee != null ? String(fee!.pmFee) : "", retainer: fee!.retainerWeekly != null ? String(fee!.retainerWeekly) : "", rows: fee!.stages.map(toRow) };
    if (p) {
      // Stages already invoiced stay; the rest are replaced by what the contract says
      const locked = base.rows.filter(x => x.locked);
      setEdit({
        pmFee: p.pmFee != null ? String(p.pmFee) : base.pmFee,
        retainer: p.retainerWeekly != null ? String(p.retainerWeekly) : base.retainer,
        rows: [...locked, ...p.stages.map(x => ({ ...blank(x.label, String(x.amount), x.milestone ?? ""), offsetDays: x.offsetDays ? String(x.offsetDays) : "", dueDate: x.dueDate ?? "" }))],
      });
      setRead({ warnings: [...(locked.length ? ["Stages already invoiced are kept as they are"] : []), ...p.warnings], notes: j.notes ?? null, error: null });
    } else {
      setEdit(base);
      setRead({ warnings: [], notes: null, error: j.readError ?? null });
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!edit) return;
    setSaving(true);
    let res: Response;
    try {
      res = await fetch(`/api/productions/${productionId}/fee`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pmFee: edit.pmFee, retainerWeekly: edit.retainer,
          stages: edit.rows.map(r => ({ id: r.id, label: r.label, amount: r.amount, milestone: r.when || null, offsetDays: r.when ? Number(r.offsetDays) || 0 : 0, dueDate: r.dueDate || null, invoicedAt: r.invoicedAt || null, paidAt: r.paidAt || null })),
        }),
      });
    } catch { return alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setSaving(false); }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return alertDialog(body.error ?? "Couldn't save the fee");
    setFee(body);
    setEdit(null);
    setRead(null);
    onSaved?.();
  }

  const editTotal = edit ? edit.rows.reduce((s, r) => s + (Number(r.amount) || 0), 0) : 0;
  const empty = fee.pmFee == null && fee.stages.length === 0 && !fee.retainerWeekly;

  return (
    <div className="rounded-lg border p-4 space-y-3" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-semibold text-white text-sm">PM fee</h3>
          <p className="text-xs" style={muted}>
            PSG&apos;s fee for managing this show, in one payment or several, and any weekly retainer. Staff only; Finance set it up and invoice it from Finance › Production Management.{fee.deal ? ` From the deal "${fee.deal.title}".` : ""}
          </p>
        </div>
        {!edit && fee.canEdit && (
          <button type="button" onClick={startEdit} className="text-xs border px-3 py-1.5 rounded hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>
            {empty ? "+ Add PM fee" : "Edit"}
          </button>
        )}
      </div>

      {(fee.contract || fee.canEdit) && (
        <div className="flex flex-wrap items-center gap-3 text-xs" style={muted}>
          {fee.contract
            ? <span>PM contract: <a href={`/api/productions/${productionId}/fee/contract`} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">{fee.contract.name}</a>{fee.contract.at ? ` · uploaded ${fmtDate(fee.contract.at)}` : ""}</span>
            : <span>No PM contract uploaded yet.</span>}
          {fee.canEdit && (
            <label className={`border px-3 py-1.5 rounded hover:bg-white/5 ${reading ? "opacity-50" : "cursor-pointer"}`} style={{ borderColor: "var(--psg-card-border)" }}>
              {reading ? (fee.readOn ? "Reading the contract…" : "Uploading…") : fee.contract ? "Upload a new contract" : fee.readOn ? "Upload the contract (the Hub reads it)" : "Upload the contract"}
              <input type="file" accept=".pdf,.doc,.docx,.txt,image/*" className="sr-only" disabled={reading} onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
            </label>
          )}
        </div>
      )}

      {!edit && !empty && (
        <>
          <div className="flex gap-6 flex-wrap text-sm">
            <span className="text-white">Fee {fee.pmFee != null ? gbp(fee.pmFee) : "—"}</span>
            <span style={{ color: "#4ade80" }}>Paid {gbp(paid)}</span>
            <span style={{ color: "#fbbf24" }}>Invoiced {gbp(invoiced)}</span>
            <span style={muted}>To invoice {gbp(Math.max(0, total - paid - invoiced))}</span>
            {fee.retainerWeekly ? <span className="text-white">Retainer {gbp(fee.retainerWeekly)} a playing week</span> : null}
            {fee.pmFee != null && Math.round(total) !== Math.round(fee.pmFee) && <span style={{ color: "#fbbf24" }}>Stages add up to {gbp(total)}</span>}
          </div>
          {fee.stages.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" style={{ minWidth: 520 }}>
                <thead><tr style={muted}>
                  <th className="text-left font-medium py-1">Stage</th><th className="text-right font-medium py-1">Amount</th>
                  <th className="text-left font-medium py-1 pl-4">When</th><th className="text-left font-medium py-1">Due</th><th className="text-left font-medium py-1">Status</th>
                </tr></thead>
                <tbody>
                  {fee.stages.map(s => (
                    <tr key={s.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                      <td className="py-1.5 text-white">{s.label}</td>
                      <td className="py-1.5 text-right text-white">{gbp(s.amount)}</td>
                      <td className="py-1.5 pl-4" style={muted}>{whenText(s)}</td>
                      <td className="py-1.5" style={{ color: !isPaid(s) && s.dueDate && s.dueDate.slice(0, 10) < londonToday() ? "#f87171" : "var(--psg-muted)" }}>{s.dueDate ? fmtDate(s.dueDate) : "—"}</td>
                      <td className="py-1.5" style={{ color: isPaid(s) ? "#4ade80" : isInvoiced(s) ? "#fbbf24" : "var(--psg-muted)" }}>
                        {s.invoice
                          ? s.invoice.status === "paid" ? `Paid · ${s.invoice.number ?? ""}` : s.invoice.number ? `Invoiced · ${s.invoice.number}` : "Draft invoice"
                          : s.paidAt ? `Paid ${fmtDate(s.paidAt)}` : s.invoicedAt ? `Invoiced ${fmtDate(s.invoicedAt)}` : "Not invoiced"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {edit && (
        <form onSubmit={save} className="space-y-3">
          {read && (
            <div role="status" className="rounded border px-3 py-2 text-xs space-y-1" style={{ borderColor: "#a16207", backgroundColor: "rgba(161,98,7,0.12)", color: "#fde68a" }}>
              {read.error
                ? <p>{read.error} The contract is saved; type the fee and stages in below.</p>
                : <p><b>Read from the contract.</b> Check every amount and date against it before saving: nothing is saved until you press Save.</p>}
              {read.warnings.map(w => <p key={w}>• {w}</p>)}
              {read.notes && <p>Also in the contract: {read.notes}</p>}
            </div>
          )}
          <div className="flex gap-3 items-end flex-wrap">
            <div>
              <label htmlFor={`pmfee-amount-${productionId}`} className="block text-xs mb-1" style={muted}>PM fee (£)</label>
              <input id={`pmfee-amount-${productionId}`} type="number" min={0} step="0.01" className={inp} style={{ ...inpStyle, width: "10rem" }} value={edit.pmFee} onChange={e => setEdit({ ...edit, pmFee: e.target.value })} />
            </div>
            <button type="button" onClick={() => preset("one")} className="text-xs border px-3 py-2 rounded hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>One payment</button>
            <button type="button" onClick={() => preset("three")} className="text-xs border px-3 py-2 rounded hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Split 30/40/30</button>
            <div className="ml-auto">
              <label htmlFor={`pmfee-retainer-${productionId}`} className="block text-xs mb-1" style={muted}>Retainer per playing week (£, if any)</label>
              <input id={`pmfee-retainer-${productionId}`} type="number" min={0} step="0.01" className={inp} style={{ ...inpStyle, width: "10rem" }} value={edit.retainer} onChange={e => setEdit({ ...edit, retainer: e.target.value })} />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm" style={{ minWidth: 820 }}>
              <thead><tr style={muted}>
                <th className="text-left font-medium py-1 text-xs">Stage</th><th className="text-left font-medium py-1 text-xs">Amount</th>
                <th className="text-left font-medium py-1 text-xs">Payable</th><th className="text-left font-medium py-1 text-xs">Days ±</th>
                <th className="text-left font-medium py-1 text-xs">Date</th>
                <th className="text-left font-medium py-1 text-xs" title="Only for stages invoiced outside the Hub">Invoiced</th><th className="text-left font-medium py-1 text-xs">Paid</th><th />
              </tr></thead>
              <tbody>
                {edit.rows.map((r, i) => {
                  const md = r.when ? mDate(r.when) : null;
                  return (
                    <tr key={r.id ?? `n${i}`}>
                      <td className="pr-2 py-1"><input aria-label="Stage name" required className={inp} style={inpStyle} value={r.label} onChange={e => setRow(i, { label: e.target.value })} /></td>
                      <td className="pr-2 py-1"><input aria-label={`${r.label} amount`} type="number" min={0} step="0.01" required disabled={r.locked} title={r.locked ? "On an invoice: change it there" : undefined} className={inp} style={inpStyle} value={r.amount} onChange={e => setRow(i, { amount: e.target.value })} /></td>
                      <td className="pr-2 py-1">
                        <select aria-label={`${r.label} payable`} disabled={r.locked} className={inp} style={inpStyle} value={r.when} onChange={e => setRow(i, { when: e.target.value })}>
                          <option value="">On a date</option>
                          {fee.milestones.map(m => <option key={m.key} value={m.key}>{m.label}{m.date ? ` (${fmtDate(m.date)})` : " (no date yet)"}</option>)}
                        </select>
                      </td>
                      <td className="pr-2 py-1"><input aria-label={`${r.label} days before or after`} type="number" disabled={!r.when || r.locked} placeholder="0" title="Minus for before, e.g. -14" className={inp} style={{ ...inpStyle, width: "5rem" }} value={r.offsetDays} onChange={e => setRow(i, { offsetDays: e.target.value })} /></td>
                      <td className="pr-2 py-1">
                        {r.when && md
                          ? <span className="text-xs" style={muted}>Follows the show</span>
                          : <input aria-label={`${r.label} date`} type="date" disabled={r.locked} required={!r.locked} title={r.when ? "The show has no date for this yet: type one; it follows the show once it has" : undefined} className={inp} style={inpStyle} value={r.dueDate} onChange={e => setRow(i, { dueDate: e.target.value })} />}
                      </td>
                      <td className="pr-2 py-1"><input aria-label={`${r.label} invoiced on`} type="date" disabled={r.locked} className={inp} style={inpStyle} value={r.invoicedAt} onChange={e => setRow(i, { invoicedAt: e.target.value })} /></td>
                      <td className="pr-2 py-1"><input aria-label={`${r.label} paid on`} type="date" disabled={r.locked} className={inp} style={inpStyle} value={r.paidAt} onChange={e => setRow(i, { paidAt: e.target.value })} /></td>
                      <td className="py-1">{!r.locked && <button type="button" aria-label={`Remove ${r.label}`} onClick={() => setEdit({ ...edit, rows: edit.rows.filter((_, j) => j !== i) })} className="text-red-400 px-1">×</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <button type="button" onClick={() => setEdit({ ...edit, rows: [...edit.rows, blank()] })} className="text-xs text-blue-400">+ Add stage</button>
            <span className="text-xs" style={{ color: Math.round(editTotal) === Math.round(Number(edit.pmFee) || 0) ? "var(--psg-muted)" : "#fbbf24" }}>Stages total {gbp(editTotal)}</span>
          </div>
          <p className="text-xs" style={muted}>Leave Invoiced and Paid blank: Finance make the invoices from Finance › Production Management and they fill in by themselves. Use them only for a stage invoiced outside the Hub.</p>
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="text-white px-4 py-1.5 rounded text-sm font-medium hover:opacity-90 disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{saving ? "Saving…" : "Save"}</button>
            <button type="button" onClick={() => { setEdit(null); setRead(null); }} className="border px-4 py-1.5 rounded text-sm hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}
