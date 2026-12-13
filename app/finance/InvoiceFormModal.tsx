// Finance new/edit invoice form modal.
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { BLANK_INV, PURCHASE_STATUSES, SALES_STATUSES, inp, inpStyle, type InvoiceLine } from "./financeTypes";
import { VAT_RATES, lineNet, lineTotals } from "@/lib/salesInvoiceCore";
import { fmtMoney } from "@/lib/format";
import NominalSelect from "@/components/NominalSelect";
import { CURRENCIES, isCurrency } from "@/lib/currencyCore";

type Props = {
  invForm: typeof BLANK_INV & { id?: number };
  setInvForm: Dispatch<SetStateAction<typeof BLANK_INV & { id?: number }>>;
  setShowForm: Dispatch<SetStateAction<boolean>>;
  saveInv: (e: React.FormEvent) => void;
  // The supplier's own invoice, on a new purchase invoice (optional, 6 Dec 2026)
  file?: File | null;
  setFile?: (f: File | null) => void;
};

export default function InvoiceFormModal({ invForm, setInvForm, setShowForm, saveInv, file, setFile }: Props) {
  // A fresh form starts with no file picked
  useEffect(() => { setFile?.(null); }, [setFile]);
  // Which company it's for (cash flow and money owed, 5 Dec 2026)
  const [entities, setEntities] = useState<{ id: number; name: string; archived?: boolean; sageBook?: string }[]>([]);
  useEffect(() => {
    let live = true;
    fetch("/api/entities").then(r => (r.ok ? r.json() : [])).then((l: { id: number; name: string; archived?: boolean; sageBook?: string }[]) => { if (live) setEntities(l.filter(e => !e.archived || e.id === invForm.entityId)); }).catch(() => {});
    return () => { live = false; };
  }, [invForm.entityId]);
  // TWS is its own Sage company (13 Dec 2026): a TWS invoice is coded from TWS's list
  const book = entities.find(e => e.id === invForm.entityId)?.sageBook === "tws" ? "tws" : "psg";
  // Editing: load its lines (6 Dec 2026)
  useEffect(() => {
    if (!invForm.id || invForm.type !== "sales") return;
    let live = true;
    fetch(`/api/invoices/${invForm.id}`).then(r => (r.ok ? r.json() : null)).then(d => {
      // In another currency (13 Dec 2026): its prices shown in that currency (the Hub keeps pounds)
      const rate = d?.currency && d.currency !== "GBP" && d.exchangeRate ? d.exchangeRate : 1;
      if (live && d?.lines) setInvForm(f => ({ ...f, lines: d.lines.map((l: InvoiceLine) => ({ description: l.description, quantity: l.quantity, unitPrice: rate === 1 ? l.unitPrice : Math.round(Number(l.unitPrice) * rate * 10000) / 10000, vatRate: l.vatRate, nominalCode: l.nominalCode ?? null })) }));
    }).catch(() => {});
    return () => { live = false; };
  }, [invForm.id, invForm.type, setInvForm]);
  const lines = invForm.lines ?? [];
  const setLine = (i: number, patch: Partial<InvoiceLine>) => setInvForm(f => ({ ...f, lines: (f.lines ?? []).map((l, j) => (j === i ? { ...l, ...patch } : l)) }));
  const addLine = () => setInvForm(f => {
    const ls = f.lines ?? [];
    // The first line starts from what was typed as one figure
    const first = !ls.length && Number(f.netAmount) > 0
      ? { description: f.description ?? "", quantity: 1, unitPrice: Number(f.netAmount), vatRate: Number(f.netAmount) > 0 && Number(f.vatAmount) === 0 ? 0 : 20 }
      : null;
    return { ...f, lines: [...ls, first ?? { description: "", quantity: 1, unitPrice: "", vatRate: 20 }] };
  });
  const num = (v: number | string) => Number(v) || 0;
  // Another currency (13 Dec 2026, sales only): prices and totals in it
  const cur = invForm.type === "sales" && isCurrency(invForm.currency) ? invForm.currency : "GBP";
  const sym = CURRENCIES[cur];
  const fmtCur = (n: number) => cur === "GBP" ? fmtMoney(n) : `${sym}${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const rate = Number(invForm.exchangeRate) || 0;
  const totals = lineTotals(lines.map(l => ({ description: l.description, quantity: num(l.quantity), unitPrice: num(l.unitPrice), vatRate: l.vatRate })));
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
      <div className="rounded-xl shadow-2xl w-full max-w-2xl border" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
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
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Nominal code{invForm.type === "sales" && lines.length > 0 ? " (lines without their own)" : ""}</label>
              <NominalSelect book={book} value={invForm.nominalCode} onChange={v => setInvForm(f => ({ ...f, nominalCode: v }))} side={invForm.type === "sales" ? "income" : "cost"}
                blankLabel={invForm.type === "sales" ? "Sage's sales default" : "The supplier's code, else Sage's purchase default"} className={inp} style={inpStyle} />
            </div>
            {invForm.type === "sales" && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Currency</label>
                  <select className={inp} style={inpStyle} value={cur} onChange={e => setInvForm(f => ({ ...f, currency: e.target.value, exchangeRate: e.target.value === "GBP" ? null : f.exchangeRate }))}>
                    <option value="GBP">Pounds (£)</option><option value="EUR">Euros (€)</option><option value="USD">Dollars ($)</option>
                  </select>
                </div>
                {cur !== "GBP" && (
                  <div>
                    <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>{cur} to £1</label>
                    <input type="number" step="0.0001" min="0" required className={inp} style={inpStyle} value={invForm.exchangeRate ?? ""} onChange={e => setInvForm(f => ({ ...f, exchangeRate: e.target.value === "" ? null : Number(e.target.value) }))} placeholder="e.g. 1.17" />
                  </div>
                )}
                {cur !== "GBP" && <p className="col-span-2 text-xs -mt-1" style={{ color: "var(--psg-muted)" }}>Type prices in {cur}. The Hub keeps the invoice in pounds at this rate (for totals, VAT and Sage); the client&apos;s copy shows {cur}, with the VAT in pounds as HMRC asks.</p>}
              </div>
            )}
            {invForm.type === "sales" && lines.length > 0 ? (
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Lines</label>
                <div className="space-y-2">
                  {lines.map((l, i) => (
                    <div key={i} className="grid grid-cols-[1fr_64px_96px_84px_80px_24px] gap-2 items-center">
                      <input aria-label="Line description" required className={inp} style={inpStyle} value={l.description} onChange={e => setLine(i, { description: e.target.value })} placeholder="What it's for" />
                      <input aria-label="Quantity" type="number" step="any" className={inp} style={inpStyle} value={l.quantity} onChange={e => setLine(i, { quantity: e.target.value })} />
                      <input aria-label={`Unit price (${sym})`} type="number" step="0.01" className={inp} style={inpStyle} value={l.unitPrice} onChange={e => setLine(i, { unitPrice: e.target.value })} placeholder={sym} />
                      <select aria-label="VAT rate" className={inp} style={inpStyle} value={l.vatRate} onChange={e => setLine(i, { vatRate: Number(e.target.value) })}>
                        {VAT_RATES.map(v => <option key={v.rate} value={v.rate}>{v.label}</option>)}
                      </select>
                      <span className="text-right text-sm text-white">{fmtCur(lineNet({ quantity: num(l.quantity), unitPrice: num(l.unitPrice) }))}</span>
                      <button type="button" aria-label="Remove line" onClick={() => setInvForm(f => ({ ...f, lines: (f.lines ?? []).filter((_, j) => j !== i) }))} className="text-red-400 hover:text-red-300">×</button>
                      <div className="col-span-6 -mt-1">
                        <NominalSelect book={book} ariaLabel="Line nominal code" value={l.nominalCode} onChange={v => setLine(i, { nominalCode: v })} side="income" blankLabel="Nominal code: as the invoice" className={inp + " text-xs"} style={inpStyle} />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex items-start justify-between mt-2">
                  <button type="button" onClick={addLine} className="text-xs text-blue-400 hover:text-blue-300">+ Add a line</button>
                  <div className="text-sm text-right space-y-0.5" style={{ color: "var(--psg-muted)" }}>
                    <div>Net <span className="text-white">{fmtCur(totals.net)}</span></div>
                    {totals.split.map(sp => <div key={sp.rate}>VAT {sp.label} <span className="text-white">{fmtCur(sp.vat)}</span></div>)}
                    <div className="font-semibold text-white">Total {fmtCur(totals.gross)}</div>
                    {cur !== "GBP" && rate > 0 && <div className="text-xs">In pounds about {fmtMoney(totals.gross / rate)}</div>}
                  </div>
                </div>
              </div>
            ) : (
              <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Net Amount ({sym})</label>
                <input type="number" step="0.01" min="0" className={inp} style={inpStyle} value={invForm.netAmount ?? 0} onChange={e => setInvForm(f => ({ ...f, netAmount: Number(e.target.value) }))} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>VAT ({sym})</label>
                <input type="number" step="0.01" min="0" className={inp} style={inpStyle} value={invForm.vatAmount ?? 0} onChange={e => setInvForm(f => ({ ...f, vatAmount: Number(e.target.value) }))} />
              </div>
            </div>
                {invForm.type === "sales" && <button type="button" onClick={addLine} className="text-xs text-blue-400 hover:text-blue-300">+ Put it in lines (quantity, price, VAT rate)</button>}
              </>
            )}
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
                {(invForm.type === "sales" ? SALES_STATUSES : PURCHASE_STATUSES).filter(s => s.key !== "void").map(s => (
                  <option key={s.key} value={s.key}>{s.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Notes</label>
              <textarea rows={2} className={inp} style={inpStyle} value={invForm.notes ?? ""} onChange={e => setInvForm(f => ({ ...f, notes: e.target.value }))} />
            </div>
            {invForm.type === "purchase" && !invForm.id && setFile && (
              <div>
                <label htmlFor="inv-file" className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Their invoice (PDF or photo, optional)</label>
                <input id="inv-file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp,image/heic" className="text-xs" style={{ color: "var(--psg-muted)" }} onChange={e => setFile(e.target.files?.[0] ?? null)} />
                {!file && <p className="text-xs mt-1" style={{ color: "#f59e0b" }}>No PDF yet: whoever approves or pays it won&apos;t see the supplier&apos;s own invoice. You can add it later from the invoice.</p>}
              </div>
            )}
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
