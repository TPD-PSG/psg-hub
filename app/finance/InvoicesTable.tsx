// Finance sales/purchase invoices table.
import { Fragment, useEffect, useRef, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { fmtDate, fmtMoney as fmt } from "@/lib/format";
import type { Expense, Invoice } from "./financeTypes";
import { isDraftInvoice, isOverdue } from "./financeTypes";
import StatusBadge from "./StatusBadge";
import type { Pick } from "./InvoiceList";
import { useFinanceViewOnly } from "./viewOnly";

type Props = {
  tab: string;
  visibleInv: Invoice[];
  invStatuses: { key: string; label: string; color: string }[];
  setSelectedInv: Dispatch<SetStateAction<Invoice | null>>;
  setSelectedExp: Dispatch<SetStateAction<Expense | null>>;
  openEditInv: (inv: Invoice) => void;
  confirmDelete: number | null;
  setConfirmDelete: Dispatch<SetStateAction<number | null>>;
  delInv: (id: number) => void;
  filtered?: boolean;
  pick?: Pick;
  /** The open invoice: its details show under its row (7 Dec 2026). */
  selectedId?: number | null;
  /** The open invoice's details. inline = under its row; otherwise (not in this list) as a side panel. */
  detail?: (inline: boolean) => ReactNode;
};

export default function InvoicesTable({ tab, visibleInv, invStatuses, setSelectedInv, setSelectedExp, openEditInv, confirmDelete, setConfirmDelete, delInv, filtered, pick, selectedId, detail }: Props) {
  const viewOnly = useFinanceViewOnly();
  const openRow = useRef<HTMLTableRowElement>(null);
  const inList = selectedId != null && visibleInv.some(i => i.id === selectedId);
  // bring the clicked invoice's row to the top so its details sit just below it
  useEffect(() => { if (inList) openRow.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [selectedId, inList]);
  const sales = tab === "sales";
  const cols = (pick ? 11 : 10) + (sales ? 1 : 0);
  return (
    <>
    <div className="rounded-lg border overflow-hidden" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
      <table className="w-full text-sm">
        <thead>
          <tr style={{ borderBottom: "1px solid var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.03)" }}>
            {pick && <th className="pl-4 py-3 w-8"><input type="checkbox" aria-label="Tick all showing" checked={visibleInv.length > 0 && visibleInv.every(i => pick.picked.has(i.id))} onChange={e => pick.setAll(e.target.checked)} /></th>}
            <th className="px-4 py-3 text-left font-medium text-white">Reference</th>
            <th className="px-4 py-3 text-left font-medium text-white">{tab === "sales" ? "Client" : "Supplier"}</th>
            <th className="px-4 py-3 text-left font-medium text-white">Description</th>
            <th className="px-4 py-3 text-left font-medium text-white">Production</th>
            <th className="px-4 py-3 text-right font-medium text-white">Net</th>
            <th className="px-4 py-3 text-right font-medium text-white">VAT</th>
            <th className="px-4 py-3 text-right font-medium text-white">Total</th>
            <th className="px-4 py-3 text-left font-medium text-white">Due</th>
            <th className="px-4 py-3 text-left font-medium text-white">Status</th>
            {sales && <th className="px-4 py-3 text-left font-medium text-white">Emailed</th>}
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody>
          {visibleInv.map(inv => {
            const overdue = isOverdue(inv.dueDate, inv.status);
            const open = inv.id === selectedId;
            return (
              <Fragment key={inv.id}>
              <tr ref={open ? openRow : undefined} aria-expanded={open} onClick={() => { setSelectedInv(open ? null : inv); setSelectedExp(null); }} className="border-t hover:bg-white/5 transition-colors cursor-pointer group" style={{ borderColor: "var(--psg-card-border)", ...(inv.status === "void" ? { opacity: 0.55 } : {}), ...(pick?.picked.has(inv.id) || open ? { backgroundColor: "rgba(91,141,239,0.08)" } : {}) }}>
                {pick && <td className="pl-4 py-3" onClick={e => e.stopPropagation()}><input type="checkbox" aria-label={`Tick ${inv.party} ${inv.number || inv.reference || ""}`} checked={pick.picked.has(inv.id)} onChange={() => pick.toggle(inv.id)} /></td>}
                <td className="px-4 py-3 font-mono text-xs" style={{ color: "var(--psg-muted)" }}>
                  <div className={inv.number ? "text-white" : ""}>{inv.number || inv.reference || "—"}</div>
                  {inv.kind === "credit" && <div className="font-sans" style={{ color: "#a78bfa" }}>Credit note{inv.creditFor?.number ? ` · ${inv.creditFor.number}` : ""}</div>}
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium text-white">{inv.party}</div>
                  {(inv.entity || !(inv.clientId || inv.supplierId)) && (
                    <div className="text-xs" style={{ color: "var(--psg-muted)" }}>
                      {inv.entity ? inv.entity.shortName || inv.entity.name : ""}
                      {!(inv.clientId || inv.supplierId) && <span title={`Not linked to a ${tab === "sales" ? "client" : "supplier"} record yet`} style={{ color: "#f59e0b" }}>{inv.entity ? " · " : ""}not linked</span>}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3" style={{ color: "var(--psg-muted)" }}>{inv.description}</td>
                <td className="px-4 py-3 text-xs" style={{ color: "var(--psg-muted)" }}>{inv.production || "—"}</td>
                <td className="px-4 py-3 text-right font-medium text-white">{fmt(inv.netAmount)}</td>
                <td className="px-4 py-3 text-right text-xs" style={{ color: "var(--psg-muted)" }}>{inv.vatAmount > 0 ? fmt(inv.vatAmount) : "—"}</td>
                <td className="px-4 py-3 text-right font-medium text-white">
                  {inv.kind === "credit" ? "−" : ""}{fmt(inv.netAmount + inv.vatAmount)}
                  {inv.kind !== "credit" && inv.status !== "paid" && (inv.paidAmount ?? 0) > 0 && <div className="text-xs font-normal" style={{ color: "#f59e0b" }}>{fmt(inv.netAmount + inv.vatAmount - (inv.paidAmount ?? 0))} left</div>}
                </td>
                <td className="px-4 py-3 text-sm" style={{ color: overdue ? "#ef4444" : "var(--psg-muted)" }}>{overdue && "⚠ "}{fmtDate(inv.dueDate)}</td>
                <td className="px-4 py-3">{inv.kind !== "credit" && inv.status !== "paid" && (inv.paidAmount ?? 0) > 0
                  ? <span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ backgroundColor: "#f59e0b22", color: "#f59e0b" }}>Part paid</span>
                  : inv.writtenOffAt ? <span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ backgroundColor: "#ef444422", color: "#f87171" }}>Written off</span>
                  : <StatusBadge status={inv.status} statuses={invStatuses} />}
                  {inv.type === "purchase" && (inv.approval === "waiting" || inv.approval === "queried") && (
                    <div className="mt-1"><span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ backgroundColor: inv.approval === "queried" ? "#f59e0b22" : "#5b8def22", color: inv.approval === "queried" ? "#f59e0b" : "#93b4f5" }}>{inv.approval === "queried" ? "Queried" : "Waiting approval"}</span></div>
                  )}</td>
                {sales && <td className="px-4 py-3 text-xs whitespace-nowrap">{sentCell(inv)}</td>}
                <td className="px-4 py-3 opacity-0 group-hover:opacity-100 transition-opacity" onClick={e => e.stopPropagation()}>
                  <div className="flex gap-3 items-center">
                    {inv.status !== "void" && !viewOnly && <button onClick={() => openEditInv(inv)} className="text-xs text-blue-400 hover:text-blue-300">Edit</button>}
                    {!isDraftInvoice(inv) || viewOnly ? null : confirmDelete === inv.id ? (
                      <><button onClick={() => delInv(inv.id)} className="text-xs text-red-400 hover:text-red-300">Yes</button><button onClick={() => setConfirmDelete(null)} className="text-xs" style={{ color: "var(--psg-muted)" }}>No</button></>
                    ) : (
                      <button onClick={() => setConfirmDelete(inv.id)} className="text-xs text-red-400 hover:text-red-300">Delete</button>
                    )}
                  </div>
                </td>
              </tr>
              {open && detail && (
                <tr style={{ backgroundColor: "rgba(91,141,239,0.04)" }}><td colSpan={cols} className="px-4 pb-4 pt-1">{detail(true)}</td></tr>
              )}
              </Fragment>
            );
          })}
          {visibleInv.length === 0 && (
            <tr><td colSpan={cols} className="px-4 py-10 text-center text-sm" style={{ color: "var(--psg-muted)" }}>{filtered ? "Nothing matches: try fewer filters" : `No ${tab === "sales" ? "sales invoices" : "purchase invoices"} yet`}</td></tr>
          )}
        </tbody>
      </table>
    </div>
    {/* a credit note opened from an invoice that isn't in this list still opens, down the side */}
    {selectedId != null && !inList && detail?.(false)}
    </>
  );
}

/** The Emailed column on Sales (12 Dec 2026): when it went, didn't arrive, or not sent yet. */
function sentCell(inv: Invoice) {
  if (inv.bouncedAt) return <span title={inv.bounceNote ?? undefined} className="px-2 py-0.5 rounded-full font-medium" style={{ backgroundColor: "#ef444422", color: "#f87171" }}>Didn&apos;t arrive</span>;
  if (inv.sentAt && inv.changedSinceSentAt) return <span title="Changed since it was emailed: send it again" className="font-medium" style={{ color: "#f59e0b" }}>Changed</span>;
  if (inv.sentAt) return <span title={inv.sentTo ? `To ${inv.sentTo}` : undefined} style={{ color: "var(--psg-muted)" }}>{fmtDate(inv.sentAt)}</span>;
  if (inv.status === "void" || inv.status === "paid" || isDraftInvoice(inv)) return <span style={{ color: "var(--psg-muted)" }}>-</span>;
  return <span className="font-medium" style={{ color: "#f59e0b" }}>Not sent</span>;
}
