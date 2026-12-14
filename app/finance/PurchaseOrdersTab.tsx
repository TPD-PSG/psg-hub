"use client";
// Finance › Purchase orders (8 Dec 2026, Toby: "make a proper PO section", "TWS ones should be
// separate from PSG", "always wait for finance"). PSG and TWS are separate lists. Every PSG PO waits
// for Finance; TWS keep their approval limit and raise theirs in their space. Finance approves or
// sends back with a reason; whoever raised it (and a crew booking's PM) is told.
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { fmtDate, fmtMoney } from "@/lib/format";
import { confirmDialog } from "@/components/Dialogs";
import type { PoForPdf, PoCompany } from "@/lib/poPdf";

type Side = "psg" | "tws";
type Line = { description: string; quantity: number; unit: string | null; unitCost: number };
type PO = {
  id: number; number: string; status: string; statusLabel: string; supplier: string; company: string | null;
  for: { kind: string; label: string; href: string | null } | null;
  total: number; invoiced: number; left: number; lines: Line[]; notes: string | null; sentBack: string | null; crewCancelled?: boolean; bills?: { reference: string | null; date: string | null; net: number; expenses: number; fee: number }[]; pdf: PoForPdf; pdfCompany: PoCompany;
  raisedBy: string | null; mine: boolean; approvedBy: string | null; createdAt: string; approvedAt: string | null;
  productionId?: number | null; budgetLine?: { id: number; label: string; nominal: string | null } | null;
};
type Meta = { suppliers: { id: number; name: string }[]; productions: { id: number; name: string; entityId: number | null }[]; entities: { id: number; name: string }[] };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const inp = "w-full rounded px-2.5 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const btn = "px-3 py-1.5 rounded text-sm font-medium border disabled:opacity-50";
const solid = { backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "#fff" };
const CHIP: Record<string, string> = {
  draft: "bg-white/10 text-gray-300", awaiting_approval: "bg-sky-900/50 text-sky-300", approved: "bg-green-900/50 text-green-300",
  ordered: "bg-indigo-900/50 text-indigo-300", delivered: "bg-emerald-900/50 text-emerald-300", cancelled: "bg-red-900/30 text-red-300",
};
const FILTERS: { key: string; label: string; match: (p: PO) => boolean }[] = [
  { key: "waiting", label: "Waiting for Finance", match: p => p.status === "awaiting_approval" },
  { key: "draft", label: "Drafts and sent back", match: p => p.status === "draft" },
  { key: "open", label: "Approved and ordered", match: p => p.status === "approved" || p.status === "ordered" },
  { key: "delivered", label: "Delivered", match: p => p.status === "delivered" },
  { key: "cancelled", label: "Cancelled", match: p => p.status === "cancelled" },
  { key: "all", label: "All", match: () => true },
];
const errOf = async (r: Response) => (await r.json().catch(() => ({}))).error ?? "That didn't work";

export default function PurchaseOrdersTab({ viewOnly }: { viewOnly?: boolean }) {
  const params = useSearchParams();
  const [side, setSide] = useState<Side>(params.get("side") === "tws" ? "tws" : "psg");
  const [filter, setFilter] = useState("waiting");
  const [q, setQ] = useState("");
  const [pos, setPos] = useState<PO[] | null>(null);
  const [canApprove, setCanApprove] = useState(false);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [open, setOpen] = useState<number | null>(() => Number(params.get("po")) || null);
  const [making, setMaking] = useState(false);
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);
  const reload = () => setTick(t => t + 1);

  useEffect(() => {
    let live = true;
    fetch(`/api/finance/purchase-orders?side=${side}${side === "psg" && !meta ? "&meta=1" : ""}`)
      .then(async r => {
        const j = await r.json().catch(() => null);
        if (!live) return;
        if (!r.ok || !j) return setErr(j?.error ?? "Couldn't load the purchase orders");
        setErr(""); setPos(j.pos); setCanApprove(!!j.canApprove);
        if (j.suppliers) setMeta({ suppliers: j.suppliers, productions: j.productions, entities: j.entities });
      })
      .catch(() => { if (live) setErr("Couldn't reach the Hub"); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- meta only needs loading once
  }, [side, tick]);

  // A link to one PO (?po=) opens it whatever its status
  useEffect(() => {
    if (!pos || !open) return;
    const p = pos.find(x => x.id === open);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- show the filter that holds the linked PO
    if (p && !FILTERS.find(f => f.key === filter)!.match(p)) setFilter("all");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the list first arrives
  }, [pos]);

  const counts = useMemo(() => Object.fromEntries(FILTERS.map(f => [f.key, (pos ?? []).filter(f.match).length])), [pos]);
  const shown = (pos ?? []).filter(FILTERS.find(f => f.key === filter)!.match).filter(p => {
    if (!q.trim()) return true;
    const t = q.trim().toLowerCase();
    return [p.number, p.supplier, p.for?.label, p.company, p.raisedBy].some(x => (x ?? "").toLowerCase().includes(t));
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Which company's purchase orders" className="inline-flex rounded-md border p-0.5" style={{ borderColor: "var(--psg-card-border)" }}>
          {(["psg", "tws"] as Side[]).map(s => (
            <button key={s} role="tab" aria-selected={side === s} onClick={() => { if (s !== side) { setSide(s); setPos(null); setOpen(null); setMaking(false); } }}
              className="px-4 py-1 rounded text-sm font-semibold" style={{ backgroundColor: side === s ? "var(--psg-blue)" : "transparent", color: side === s ? "#fff" : "var(--psg-muted)" }}>
              {s === "psg" ? "PSG" : "TWS"}
            </button>
          ))}
        </div>
        {side === "psg" && !viewOnly && !making && <button type="button" onClick={() => setMaking(true)} className={btn} style={solid}>+ Purchase order</button>}
      </div>
      <p className="text-sm m-0 max-w-3xl" style={muted}>
        {side === "psg"
          ? "Every PSG purchase order waits for Finance to approve it, crew booking POs included. Whoever raised it is told when it's approved or sent back."
          : "The Workshop Stoke's purchase orders. They're raised in the TWS space (Materials); ones over the TWS approval limit wait for Finance here."}
      </p>

      {making && meta && <NewPo meta={meta} onCancel={() => setMaking(false)} onMade={id => { setMaking(false); setFilter("all"); setOpen(id); reload(); }} />}

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map(f => (
          <button key={f.key} onClick={() => setFilter(f.key)} className="px-2.5 py-1 rounded-full text-xs border" style={{ borderColor: filter === f.key ? "var(--psg-blue)" : "var(--psg-card-border)", color: filter === f.key ? "#fff" : "var(--psg-muted)", backgroundColor: filter === f.key ? "rgba(59,130,246,0.15)" : "transparent" }}>
            {f.label}{pos ? ` (${counts[f.key]})` : ""}
          </button>
        ))}
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search number, supplier, show, who" aria-label="Search purchase orders" className={`${inp} max-w-xs ml-auto`} style={inpStyle} />
      </div>

      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      {!pos && !err && <p className="text-sm" style={muted}>Loading…</p>}
      {pos && !shown.length && <p className="text-sm rounded-lg border p-4" style={{ ...card, ...muted }}>{filter === "waiting" ? "Nothing waiting for Finance." : "No purchase orders here."}</p>}
      {!!shown.length && (
        <div className="rounded-lg border overflow-x-auto" style={card}>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs uppercase tracking-wider" style={muted}>
              <th className="px-3 py-2">PO</th><th className="px-3 py-2">Supplier</th><th className="px-3 py-2">For</th><th className="px-3 py-2 hidden xl:table-cell">Raised by</th>
              <th className="px-3 py-2 text-right whitespace-nowrap">Ex VAT</th><th className="px-3 py-2 text-right hidden xl:table-cell">Invoiced</th><th className="px-3 py-2">Status</th>
            </tr></thead>
            <tbody>
              {shown.map(p => (
                <Fragment key={p.id}>
                  <tr className="border-t cursor-pointer hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)" }} onClick={() => setOpen(o => (o === p.id ? null : p.id))}>
                    <td className="px-3 py-2 text-white whitespace-nowrap"><button type="button" aria-expanded={open === p.id} className="hover:underline font-semibold" onClick={e => { e.stopPropagation(); setOpen(o => (o === p.id ? null : p.id)); }}>{p.number}</button><div className="text-xs" style={muted}>{fmtDate(p.createdAt)}</div></td>
                    <td className="px-3 py-2 text-white min-w-[8rem]">{p.supplier}{p.company && <div className="text-xs" style={muted}>{p.company}</div>}</td>
                    <td className="px-3 py-2 min-w-[8rem]" style={muted}>{p.for?.label ?? "Overheads"}</td>
                    <td className="px-3 py-2 hidden xl:table-cell" style={muted}>{p.raisedBy ?? "—"}</td>
                    <td className="px-3 py-2 text-right text-white tabular-nums">{fmtMoney(p.total)}</td>
                    <td className="px-3 py-2 text-right tabular-nums hidden xl:table-cell" style={muted}>{p.invoiced ? fmtMoney(p.invoiced) : "—"}</td>
                    <td className="px-3 py-2"><span className={`px-2 py-0.5 rounded text-xs whitespace-nowrap ${CHIP[p.status] ?? ""}`}>{p.status === "draft" && p.sentBack ? "Sent back" : p.statusLabel}</span></td>
                  </tr>
                  {open === p.id && (
                    <tr style={{ borderColor: "var(--psg-card-border)" }}><td colSpan={7} className="px-3 pb-3"><Detail po={p} canApprove={canApprove && !viewOnly} viewOnly={!!viewOnly} onChanged={reload} /></td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Detail({ po, canApprove, viewOnly, onChanged }: { po: PO; canApprove: boolean; viewOnly: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [why, setWhy] = useState<string | null>(null);
  const act = useCallback(async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(true); setErr("");
    try {
      const r = await fetch(`/api/purchase-orders/${po.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...extra }) });
      if (!r.ok) setErr(await errOf(r)); else { setWhy(null); onChanged(); }
    } catch { setErr("Couldn't reach the Hub"); } finally { setBusy(false); }
  }, [po.id, onChanged]);

  return (
    <div className="rounded border p-3 space-y-3" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "var(--psg-dark-bg)" }}>
      {po.sentBack && <p className="text-sm m-0 text-red-300">Sent back: {po.sentBack}</p>}
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs" style={muted}><th className="py-1">Item</th><th className="py-1 text-right">Qty</th><th className="py-1 text-right">Each</th><th className="py-1 text-right">Line</th></tr></thead>
        <tbody>
          {po.lines.map((l, i) => (
            <tr key={i}><td className="py-1 text-white">{l.description}</td><td className="py-1 text-right tabular-nums" style={muted}>{l.quantity}{l.unit ? ` ${l.unit}` : ""}</td><td className="py-1 text-right tabular-nums" style={muted}>{fmtMoney(l.unitCost)}</td><td className="py-1 text-right tabular-nums text-white">{fmtMoney(l.quantity * l.unitCost)}</td></tr>
          ))}
          <tr className="border-t" style={{ borderColor: "var(--psg-card-border)" }}><td colSpan={3} className="py-1 text-right" style={muted}>Total ex VAT</td><td className="py-1 text-right tabular-nums text-white font-semibold">{fmtMoney(po.total)}</td></tr>
          {(po.bills ?? []).map((b, i) => (
            <tr key={`b${i}`}>
              <td colSpan={3} className="py-1 text-right text-xs" style={muted}>
                {b.reference ? `Invoice ${b.reference}` : "An invoice"}{b.date ? `, ${fmtDate(b.date)}` : ""}: {fmtMoney(b.net)} net
                {b.expenses > 0.005 ? <>, of which the fee is <span className="text-white">{fmtMoney(b.fee)}</span> and {fmtMoney(b.expenses)} is expenses (in Crew expenses)</> : null}
              </td>
              <td className="py-1 text-right tabular-nums text-xs" style={muted}>{fmtMoney(b.fee)}</td>
            </tr>
          ))}
          {po.invoiced > 0 && <tr><td colSpan={3} className="py-1 text-right" style={muted}>{(po.bills ?? []).some(b => b.expenses > 0.005) ? "Fee invoiced against it · left" : "Invoiced against it · left"}</td><td className="py-1 text-right tabular-nums" style={Math.abs(po.left) < 0.005 ? { color: "rgb(74,222,128)" } : po.left < 0 ? { color: "#fbbf24" } : muted}>{fmtMoney(po.invoiced)} · {fmtMoney(po.left)}</td></tr>}
          {po.invoiced > 0 && Math.abs(po.left) < 0.005 && <tr><td colSpan={4} className="py-0.5 text-right text-xs" style={{ color: "rgb(74,222,128)" }}>The fee matches the PO.</td></tr>}
          {po.left < -0.005 && <tr><td colSpan={4} className="py-0.5 text-right text-xs" style={{ color: "#fbbf24" }}>The fee is {fmtMoney(-po.left)} more than the PO.</td></tr>}
        </tbody>
      </table>
      {po.productionId && (
        <div className="flex flex-wrap items-center gap-2 text-xs" style={muted}>
          <span>Budget line:</span>
          {viewOnly || po.status === "cancelled"
            ? <span className="text-white">{po.budgetLine?.label ?? "None"}</span>
            : <span className="min-w-[14rem]"><BudgetLinePick productionId={po.productionId} value={po.budgetLine ? String(po.budgetLine.id) : ""} onChange={v => act("budget_line", { budgetLineId: v || null })} /></span>}
          {po.budgetLine?.nominal && <span>Sage nominal {po.budgetLine.nominal}</span>}
          {po.budgetLine && ["approved", "ordered", "delivered"].includes(po.status) && <span>· committed on the show&apos;s budget</span>}
        </div>
      )}
      {po.notes && <p className="text-xs m-0 whitespace-pre-wrap" style={muted}>{po.notes}</p>}
      <p className="text-xs m-0" style={muted}>
        {po.raisedBy ? `Raised by ${po.raisedBy}` : "Raised automatically"} on {fmtDate(po.createdAt)}{po.approvedBy && po.approvedAt ? ` · approved by ${po.approvedBy} on ${fmtDate(po.approvedAt)}` : ""}
        {po.for?.href && <> · <Link href={po.for.href} className="underline">Open {po.for.kind === "crew" ? "the crew booking" : "the show"}</Link></>}
      </p>
      {err && <p role="alert" className="text-sm text-red-400 m-0">{err}</p>}
      {!viewOnly && (
        <div className="flex flex-wrap items-center gap-2">
          {po.status === "awaiting_approval" && canApprove && why === null && (
            <>
              <button disabled={busy} onClick={() => act("approve")} className={btn} style={solid}>Approve</button>
              <button disabled={busy} onClick={() => setWhy("")} className={btn} style={{ borderColor: "var(--psg-card-border)", color: "#fff" }}>Send back</button>
            </>
          )}
          {po.status === "awaiting_approval" && !canApprove && <span className="text-xs" style={muted}>Waiting for Finance to approve it.</span>}
          {why !== null && (
            <div className="flex flex-wrap items-center gap-2 w-full">
              <input autoFocus value={why} onChange={e => setWhy(e.target.value)} maxLength={500} placeholder="Why it's going back (they'll see this)" aria-label="Why it's going back" className={`${inp} flex-1 min-w-[14rem]`} style={inpStyle} />
              <button disabled={busy || !why.trim()} onClick={() => act("send_back", { reason: why })} className={btn} style={solid}>Send it back</button>
              <button onClick={() => setWhy(null)} className="text-xs" style={muted}>Don&apos;t</button>
            </div>
          )}
          <button type="button" onClick={async () => { const { downloadPoPDF } = await import("@/lib/poPdf"); await downloadPoPDF(po.pdf, po.pdfCompany).catch(() => setErr("Couldn't make the PDF")); }} className={btn} style={{ borderColor: "var(--psg-card-border)", color: "#fff" }}>Download PDF</button>
          {po.status === "draft" && <button disabled={busy} onClick={() => act("submit")} className={btn} style={solid}>{po.sentBack ? "Send to Finance again" : "Send to Finance"}</button>}
          {po.status === "approved" && <button disabled={busy} onClick={() => act("order")} className={btn} style={{ borderColor: "var(--psg-card-border)", color: "#fff" }}>Mark ordered</button>}
          {(po.status === "approved" || po.status === "ordered") && <button disabled={busy} onClick={() => act("deliver")} className={btn} style={{ borderColor: "var(--psg-card-border)", color: "#fff" }}>Mark delivered</button>}
          {po.for?.kind === "crew" && po.status !== "cancelled" && <span className="text-xs ml-auto" style={muted}>Follows the crew booking: change the person or their days there.</span>}
          {!["delivered", "cancelled"].includes(po.status) && (po.for?.kind !== "crew" || po.invoiced === 0) && (
            <button disabled={busy} onClick={async () => {
              const msg = po.for?.kind === "crew"
                ? `Cancel ${po.number}? It stays cancelled even if the crew booking changes, and they can't invoice against it. Sending them for a PO again from the booking brings it back.`
                : `Cancel ${po.number}? It stays on the list as cancelled.`;
              if (await confirmDialog(msg, { confirmLabel: "Cancel the PO", danger: true })) act("cancel");
            }} className={`text-xs text-red-300${po.for?.kind === "crew" ? "" : " ml-auto"}`}>Cancel PO</button>
          )}
          {po.crewCancelled && (
            <>
              <span className="text-xs ml-auto" style={muted}>Cancelled by hand: the crew booking leaves it cancelled.</span>
              <button disabled={busy} onClick={() => act("reopen")} className="text-xs font-semibold" style={{ color: "#fff" }}>Bring it back</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

type LineIn = { description: string; quantity: string; unitCost: string };
function NewPo({ meta, onCancel, onMade }: { meta: Meta; onCancel: () => void; onMade: (id: number) => void }) {
  const [entityId, setEntityId] = useState(meta.entities.length === 1 ? String(meta.entities[0].id) : "");
  const [supplierId, setSupplierId] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [productionId, setProductionId] = useState("");
  const [budgetLineId, setBudgetLineId] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<LineIn[]>([{ description: "", quantity: "1", unitCost: "" }]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const total = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitCost) || 0), 0);
  const set = (i: number, k: keyof LineIn, v: string) => setLines(ls => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));

  async function save(submit: boolean) {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/finance/purchase-orders", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityId: entityId || null, supplierId: supplierId && supplierId !== "other" ? supplierId : null, supplierName: supplierId === "other" ? supplierName : null, productionId: productionId || null, budgetLineId: productionId && budgetLineId ? budgetLineId : null, notes, submit, lines: lines.map(l => ({ description: l.description, quantity: l.quantity, unitCost: l.unitCost })) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error ?? "That didn't save"); else onMade(j.id);
    } catch { setErr("Couldn't reach the Hub"); } finally { setBusy(false); }
  }

  return (
    <section aria-label="New purchase order" className="rounded-lg border p-4 space-y-3" style={card}>
      <h3 className="text-white font-semibold m-0">New PSG purchase order</h3>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs space-y-1" style={muted}>Company paying
          <select value={entityId} onChange={e => setEntityId(e.target.value)} className={inp} style={inpStyle}>
            <option value="">Production Solutions Group</option>
            {meta.entities.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </label>
        <label className="text-xs space-y-1" style={muted}>Supplier
          <select value={supplierId} onChange={e => setSupplierId(e.target.value)} className={inp} style={inpStyle}>
            <option value="">Pick a supplier…</option>
            {meta.suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            <option value="other">Not listed: type it</option>
          </select>
          {supplierId === "other" && <input value={supplierName} onChange={e => setSupplierName(e.target.value)} maxLength={120} placeholder="Supplier name" aria-label="Supplier name" className={`${inp} mt-1`} style={inpStyle} />}
        </label>
        <label className="text-xs space-y-1" style={muted}>For a show (optional)
          <select value={productionId} onChange={e => { setProductionId(e.target.value); setBudgetLineId(""); }} className={inp} style={inpStyle}>
            <option value="">Overheads / not a show</option>
            {meta.productions.filter(p => !entityId || !p.entityId || String(p.entityId) === entityId).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        {productionId && (
          <label className="text-xs space-y-1" style={muted}>Budget line
            <BudgetLinePick productionId={Number(productionId)} value={budgetLineId} onChange={setBudgetLineId} />
          </label>
        )}
      </div>
      <div className="space-y-2">
        {lines.map((l, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <input value={l.description} onChange={e => set(i, "description", e.target.value)} maxLength={200} placeholder="What it's for" aria-label={`Line ${i + 1} item`} className={`${inp} flex-1 min-w-[12rem]`} style={inpStyle} />
            <input value={l.quantity} onChange={e => set(i, "quantity", e.target.value)} inputMode="decimal" aria-label={`Line ${i + 1} quantity`} className={`${inp} w-20`} style={inpStyle} />
            <input value={l.unitCost} onChange={e => set(i, "unitCost", e.target.value)} inputMode="decimal" placeholder="£ each" aria-label={`Line ${i + 1} price each ex VAT`} className={`${inp} w-28`} style={inpStyle} />
            {lines.length > 1 && <button type="button" onClick={() => setLines(ls => ls.filter((_, j) => j !== i))} aria-label={`Remove line ${i + 1}`} className="text-xs" style={muted}>✕</button>}
          </div>
        ))}
        <div className="flex items-center justify-between">
          <button type="button" onClick={() => setLines(ls => [...ls, { description: "", quantity: "1", unitCost: "" }])} className="text-xs underline" style={muted}>+ Add a line</button>
          <span className="text-sm text-white">Total ex VAT <strong className="tabular-nums">{fmtMoney(total)}</strong></span>
        </div>
      </div>
      <label className="block text-xs space-y-1" style={muted}>Notes for Finance (optional)
        <textarea value={notes} onChange={e => setNotes(e.target.value)} maxLength={1000} rows={2} className={inp} style={inpStyle} />
      </label>
      {err && <p role="alert" className="text-sm text-red-400 m-0">{err}</p>}
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} onClick={() => save(true)} className={btn} style={solid}>{busy ? "Saving…" : "Send to Finance"}</button>
        <button disabled={busy} onClick={() => save(false)} className={btn} style={{ borderColor: "var(--psg-card-border)", color: "#fff" }}>Save as draft</button>
        <button onClick={onCancel} className="text-sm" style={muted}>Cancel</button>
      </div>
    </section>
  );
}

// A show's budget lines (14 Dec 2026): approved, the PO is a committed cost on the one picked, and bills
// against it go to Sage on that line's nominal code
function BudgetLinePick({ productionId, value, onChange }: { productionId: number; value: string; onChange: (v: string) => void }) {
  const [got, setGot] = useState<{ pid: number; lines: { id: number; label: string; nominal: string | null }[] } | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/finance/purchase-orders?budgetLines=${productionId}`).then(r => (r.ok ? r.json() : null)).then(j => { if (live) setGot({ pid: productionId, lines: j?.budgetLines ?? [] }); }).catch(() => { if (live) setGot({ pid: productionId, lines: [] }); });
    return () => { live = false; };
  }, [productionId]);
  const lines = got?.pid === productionId ? got.lines : null;
  return (
    <select aria-label="Budget line" value={value} onChange={e => onChange(e.target.value)} disabled={!lines} className={inp} style={inpStyle}>
      <option value="">{!lines ? "Loading…" : lines.length ? "Not against a budget line" : "This show has no budget lines yet"}</option>
      {(lines ?? []).map(l => <option key={l.id} value={l.id}>{l.label}{l.nominal ? ` (${l.nominal})` : ""}</option>)}
    </select>
  );
}
