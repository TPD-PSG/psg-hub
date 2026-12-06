// Finance new/edit invoice form modal.
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { BLANK_INV, PURCHASE_STATUSES, SALES_STATUSES, inp, inpStyle } from "./financeTypes";

type Props = {
  invForm: typeof BLANK_INV & { id?: number };
  setInvForm: Dispatch<SetStateAction<typeof BLANK_INV & { id?: number }>>;
  setShowForm: Dispatch<SetStateAction<boolean>>;
  saveInv: (e: React.FormEvent) => void;
};

export default function InvoiceFormModal({ invForm, setInvForm, setShowForm, saveInv }: Props) {
  // Which company it's for (cash flow and money owed, 5 Dec 2026)
  const [entities, setEntities] = useState<{ id: number; name: string; archived?: boolean }[]>([]);
  useEffect(() => {
    let live = true;
    fetch("/api/entities").then(r => (r.ok ? r.json() : [])).then((l: { id: number; name: string; archived?: boolean }[]) => { if (live) setEntities(l.filter(e => !e.archived || e.id === invForm.entityId)); }).catch(() => {});
    return () => { live = false; };
  }, [invForm.entityId]);
  // Clients (sales) or suppliers (purchase) to pick from, with their payment terms (6 Dec 2026)
  const [parties, setParties] = useState<{ id: number; name: string; also: string | null; termsDays: number | null }[]>([]);
  useEffect(() => {
    let live = true;
    fetch(`/api/finance/parties?type=${invForm.type}`).then(r => (r.ok ? r.json() : null)).then(d => { if (live && d) setParties(d.parties ?? []); }).catch(() => {});
    return () => { live = false; };
  }, [invForm.type]);
  const idKey = invForm.type === "sales" ? "clientId" : "supplierId";
  const who = invForm.type === "sales" ? "client" : "supplier";
  const linked = parties.find(p => p.id === invForm[idKey]) ?? null;
  const terms = linked?.termsDays ?? 30;
  // The due date the terms give, filled in while it's blank or still the one we worked out
  const [autoDue, setAutoDue] = useState<string | null>(null);
  const dueFor = (issue: string | null | undefined, days: number) => {
    if (!issue) return "";
    const d = new Date(`${issue}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  function fillDue(issue: string | null | undefined, days: number) {
    if (invForm.dueDate && invForm.dueDate !== autoDue) return; // they typed their own
    const due = dueFor(issue, days);
    setAutoDue(due || null);
    setInvForm(f => ({ ...f, dueDate: due }));
  }
  function typeParty(v: string) {
    const n = v.trim().toLowerCase();
    const hit = parties.find(p => p.name.trim().toLowerCase() === n || (p.also ?? "").trim().toLowerCase() === n) ?? null;
    setInvForm(f => ({ ...f, party: v, [idKey]: hit?.id ?? null }));
    if (hit) fillDue(invForm.issueDate, hit.termsDays ?? 30);
  }
  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="rounded-xl shadow-2xl w-full max-w-lg border" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
        <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
          <h2 className="font-semibold text-white">{invForm.id ? "Edit Invoice" : `New ${invForm.type === "sales" ? "Sales" : "Purchase"} Invoice`}</h2>
          <button onClick={() => setShowForm(false)} className="text-xl leading-none hover:text-white" style={{ color: "var(--psg-muted)" }}>×</button>
        </div>
        <div className="px-5 py-4 max-h-[75vh] overflow-y-auto">
          <form onSubmit={saveInv} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Type</label>
                <select className={inp} style={inpStyle} value={invForm.type} onChange={e => setInvForm(f => ({ ...f, type: e.target.value, status: e.target.value === "sales" ? "draft" : "received", clientId: null, supplierId: null }))}>
                  <option value="sales">Sales Invoice</option>
                  <option value="purchase">Purchase Invoice</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Reference</label>
                <input className={inp} style={inpStyle} value={invForm.reference ?? ""} onChange={e => setInvForm(f => ({ ...f, reference: e.target.value }))} placeholder="INV-001" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>{invForm.type === "sales" ? "Client" : "Supplier"} *</label>
              <input required list="inv-parties" autoComplete="off" className={inp} style={inpStyle} value={invForm.party ?? ""} onChange={e => typeParty(e.target.value)} placeholder={`Start typing a ${who}…`} />
              <datalist id="inv-parties">{parties.map(p => <option key={p.id} value={p.name} />)}</datalist>
              <p className="text-xs mt-1" style={{ color: linked ? "var(--psg-muted)" : "#f59e0b" }}>
                {linked ? `On the ${who} list · pays in ${terms} days` : invForm.party?.trim() ? `Not on the ${who} list yet: it'll be under "Names to link" until it is` : ""}
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Description *</label>
              <input required className={inp} style={inpStyle} value={invForm.description ?? ""} onChange={e => setInvForm(f => ({ ...f, description: e.target.value }))} />
            </div>
            {entities.length > 0 && (
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Company</label>
                <select className={inp} style={inpStyle} value={invForm.entityId ?? ""} onChange={e => setInvForm(f => ({ ...f, entityId: e.target.value ? Number(e.target.value) : null }))}>
                  <option value="">Not set</option>
                  {entities.map(en => <option key={en.id} value={en.id}>{en.name}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Production</label>
              <input className={inp} style={inpStyle} value={invForm.production ?? ""} onChange={e => setInvForm(f => ({ ...f, production: e.target.value }))} placeholder="e.g. Curious Incident UK Tour" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Net Amount (£)</label>
                <input type="number" step="0.01" min="0" className={inp} style={inpStyle} value={invForm.netAmount ?? 0} onChange={e => setInvForm(f => ({ ...f, netAmount: Number(e.target.value) }))} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>VAT (£)</label>
                <input type="number" step="0.01" min="0" className={inp} style={inpStyle} value={invForm.vatAmount ?? 0} onChange={e => setInvForm(f => ({ ...f, vatAmount: Number(e.target.value) }))} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Issue Date</label>
                <input type="date" className={inp} style={inpStyle} value={invForm.issueDate ?? ""} onChange={e => { const v = e.target.value; setInvForm(f => ({ ...f, issueDate: v })); fillDue(v, terms); }} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Due Date</label>
                <input type="date" className={inp} style={inpStyle} value={invForm.dueDate ?? ""} onChange={e => setInvForm(f => ({ ...f, dueDate: e.target.value }))} />
                {invForm.dueDate && invForm.dueDate === autoDue && <p className="text-xs mt-1" style={{ color: "var(--psg-muted)" }}>Issue date + {terms} days</p>}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Status</label>
              <select className={inp} style={inpStyle} value={invForm.status ?? "draft"} onChange={e => setInvForm(f => ({ ...f, status: e.target.value }))}>
                {(invForm.type === "sales" ? SALES_STATUSES : PURCHASE_STATUSES).map(s => (
                  <option key={s.key} value={s.key}>{s.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Notes</label>
              <textarea rows={2} className={inp} style={inpStyle} value={invForm.notes ?? ""} onChange={e => setInvForm(f => ({ ...f, notes: e.target.value }))} />
            </div>
            <div className="flex gap-3 pt-2">
              <button type="submit" className="text-white px-4 py-2 rounded text-sm font-medium hover:opacity-90" style={{ backgroundColor: "var(--psg-blue)" }}>{invForm.id ? "Save" : "Add Invoice"}</button>
              <button type="button" onClick={() => setShowForm(false)} className="border px-4 py-2 rounded text-sm hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
