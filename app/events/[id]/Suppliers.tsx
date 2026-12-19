"use client";

// Events stage 2.1 (19 Dec 2026, mock-up "Suppliers and kit"): the event's supplier bookings. Compare quotes,
// choose one, and raise its PO: a normal purchase order on the event's budget line, approved by Finance.
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Button, Chip, Panel } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { money, inputStyle } from "../eventUi";
import { SupplierPicker, type Picked } from "../SupplierPicker";
import KitPanels from "./Kit";

type Quote = { id: number; supplierId: number | null; supplierName: string | null; amount: number; note: string | null; chosen: boolean };
type Booking = {
  id: number; what: string; arriveAt: string | null; leaveAt: string | null; amount: number | null; notes: string | null; budgetLineId: number | null; rawStatus: string;
  supplier: { id: number | null; name: string; status: string | null } | null; quotes: Quote[];
  po: { id: number; number: string; status: string; label: string } | null; status: { label: string; tone: "good" | "warn" | "bad" | null };
};
type Data = { bookings: Booking[]; budgetLines: { id: number; department: string; description: string; budgeted: number }[]; canEdit: boolean };

const when = (v: string | null) => (v ? new Date(v).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" }) : "–");
const local = (v: string | null) => (v ? new Date(new Date(v).getTime() - new Date(v).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");
const lineLabel = (l: Data["budgetLines"][number]) => `${l.department}: ${l.description}`;

export default function SuppliersPanel({ eventId }: { eventId: number }) {
  const base = `/api/event-records/${eventId}/bookings`;
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<number | "new" | null>(null);
  const [comparing, setComparing] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    fetch(base).then(async r => { const d = await r.json().catch(() => ({})); if (r.ok) setData(d); else setError(d.error ?? "Couldn't load the bookings"); }).catch(() => setError("Couldn't load the bookings"));
  }, [base]);
  async function send(url: string, method: string, body?: unknown) {
    setError("");
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setError(d.error ?? "That didn't save"); return false; }
    setData(d);
    setRefresh(n => n + 1);
    return true;
  }
  const rows = data?.bookings ?? [];
  const live = rows.filter(b => b.rawStatus !== "cancelled");
  const booked = live.filter(b => b.status.label === "Booked").length;
  const withQuotes = rows.filter(b => b.quotes.length > 0 && !b.po);
  const current = typeof open === "number" ? rows.find(b => b.id === open) ?? null : null;

  return (
    <div className="flex flex-col gap-4">
      <Panel title="Supplier bookings">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          {live.length > 0 && <span className="text-sm" style={{ color: "var(--nl-text-muted)" }}>{booked} of {live.length} booked · {money(live.reduce((s, b) => s + (b.amount ?? 0), 0))}</span>}
          <div className="ml-auto flex gap-2">
            {withQuotes.length > 0 && <Button kind="outline" onClick={() => setComparing(true)}>Compare quotes</Button>}
            {data?.canEdit && <Button icon={Plus} onClick={() => setOpen("new")}>Add booking</Button>}
          </div>
        </div>
        {error && <p role="alert" className="text-sm m-0 mb-2" style={{ color: "var(--nl-bad)" }}>{error}</p>}
        {!data && !error && <p className="text-sm m-0">Loading…</p>}
        {data && !rows.length && <p className="text-sm m-0" style={{ color: "var(--nl-text-muted)" }}>Nothing booked yet.{data.canEdit ? " Add what the event needs from suppliers: stage, marquees, power, security, welfare." : ""}</p>}
        {rows.length > 0 && (
          <div style={{ overflowX: "auto" }}>
            <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
              <thead><tr className="nl-caps text-left">{["Supplier", "What", "Arrive", "Price", "PO", "Status"].map(h => <th key={h} className="py-1 pr-2 font-normal">{h}</th>)}</tr></thead>
              <tbody>
                {rows.map(b => (
                  <tr key={b.id} style={{ borderTop: "1px solid var(--nl-border)", opacity: b.rawStatus === "cancelled" ? 0.6 : 1 }}>
                    <td className="py-2 pr-2">
                      <button type="button" className="nl-focus text-left" onClick={() => setOpen(b.id)} style={{ background: "none", border: 0, padding: 0, color: "var(--nl-text)", cursor: "pointer", fontWeight: 600 }}>{b.supplier?.name ?? "No supplier yet"}</button>
                    </td>
                    <td className="py-2 pr-2">{b.what}</td>
                    <td className="py-2 pr-2 whitespace-nowrap">{when(b.arriveAt)}</td>
                    <td className="py-2 pr-2 tabular-nums">{b.amount != null ? money(b.amount) : "–"}</td>
                    <td className="py-2 pr-2 whitespace-nowrap">{b.po ? <a className="nl-focus underline" href={`/finance?tab=pos&po=${b.po.id}`} title={b.po.label}>{b.po.number}</a> : "–"}</td>
                    <td className="py-2"><Chip tone={b.status.tone ?? undefined}>{b.status.label}</Chip>{b.po && b.po.status === "awaiting_approval" && <div className="text-xs" style={{ color: "var(--nl-text-muted)" }}>PO with Finance</div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs m-0 mt-3" style={{ color: "var(--nl-text-muted)" }}>Purchase orders go to Sage through Finance. Hotels come from crew bookings and Accommodation. Haulage is booked with Night Run.</p>
      </Panel>
      <KitPanels eventId={eventId} refreshKey={refresh} />
      {open && <BookingModal booking={open === "new" ? null : current} data={data!} base={base} send={send} onClose={() => setOpen(null)} />}
      {comparing && (
        <Modal title="Compare quotes" onClose={() => setComparing(false)}>
          <div className="nl-scope flex flex-col gap-4">
            {withQuotes.map(b => (
              <section key={b.id}>
                <h3 className="m-0 mb-1 text-sm font-semibold">{b.what}</h3>
                {[...b.quotes].sort((x, y) => x.amount - y.amount).map((q, i) => (
                  <div key={q.id} className="flex items-center gap-2 py-1 text-sm" style={{ borderTop: "1px solid var(--nl-border)" }}>
                    <span className="flex-1">{q.supplierName ?? rowsName(q, b)}{q.note && <span style={{ color: "var(--nl-text-muted)" }}> · {q.note}</span>}</span>
                    {i === 0 && b.quotes.length > 1 && <Chip tone="good">Cheapest</Chip>}
                    {q.chosen && <Chip>Chosen</Chip>}
                    <span className="tabular-nums">{money(q.amount)}</span>
                    {data?.canEdit && !q.chosen && <Button kind="outline" onClick={() => void send(`${base}/${b.id}/quotes/${q.id}`, "PUT")}>Choose</Button>}
                  </div>
                ))}
              </section>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}

const rowsName = (q: Quote, b: Booking) => (q.supplierId && b.supplier?.id === q.supplierId ? b.supplier.name : q.supplierId ? `Supplier ${q.supplierId}` : "Unknown");

function BookingModal({ booking: b, data, base, send, onClose }: { booking: Booking | null; data: Data; base: string; send: (u: string, m: string, body?: unknown) => Promise<boolean>; onClose: () => void }) {
  const canEdit = data.canEdit;
  const locked = !!b?.po && b.po.status !== "cancelled";
  const [f, setF] = useState({ what: b?.what ?? "", arriveAt: local(b?.arriveAt ?? null), leaveAt: local(b?.leaveAt ?? null), amount: b?.amount != null ? String(b.amount) : "", budgetLineId: b?.budgetLineId ? String(b.budgetLineId) : "", notes: b?.notes ?? "" });
  const [sup, setSup] = useState<Picked | null>(b?.supplier ? { supplierId: b.supplier.id, supplierName: b.supplier.id ? null : b.supplier.name, label: b.supplier.name } : null);
  const [quote, setQuote] = useState<{ sup: Picked | null; amount: string; note: string }>({ sup: null, amount: "", note: "" });
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body: Record<string, unknown> = { what: f.what, arriveAt: f.arriveAt || null, leaveAt: f.leaveAt || null, budgetLineId: f.budgetLineId || null, notes: f.notes };
    if (!locked) Object.assign(body, { amount: f.amount === "" ? null : Number(f.amount), supplierId: sup?.supplierId ?? null, supplierName: sup?.supplierName ?? null });
    const ok = await send(b ? `${base}/${b.id}` : base, b ? "PUT" : "POST", body);
    setBusy(false);
    if (ok) onClose();
  }
  return (
    <Modal title={b ? b.what : "Add a booking"} onClose={onClose}>
      <form onSubmit={save} className="nl-scope flex flex-col gap-3">
        <fieldset disabled={!canEdit} className="flex flex-col gap-3" style={{ border: 0, padding: 0, margin: 0 }}>
          <label className="flex flex-col text-xs gap-1">What<input style={inputStyle} value={f.what} onChange={e => setF({ ...f, what: e.target.value })} placeholder="Main stage 12 × 10 m" required /></label>
          {locked ? <p className="text-sm m-0">Supplier: <b>{b?.supplier?.name}</b> · {money(b?.amount)} (on PO {b?.po?.number}; change them on the PO in Finance)</p> : (
            <div className="grid gap-2" style={{ gridTemplateColumns: "2fr 1fr" }}>
              <SupplierPicker value={sup} onChange={setSup} />
              <label className="flex flex-col text-xs gap-1">Price (£, before VAT)<input type="number" min={0} step="0.01" style={inputStyle} value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} /></label>
            </div>
          )}
          <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr" }}>
            <label className="flex flex-col text-xs gap-1">Arrives<input type="datetime-local" style={inputStyle} value={f.arriveAt} onChange={e => setF({ ...f, arriveAt: e.target.value })} /></label>
            <label className="flex flex-col text-xs gap-1">Leaves<input type="datetime-local" style={inputStyle} value={f.leaveAt} onChange={e => setF({ ...f, leaveAt: e.target.value })} /></label>
          </div>
          <label className="flex flex-col text-xs gap-1">Budget line
            <select style={inputStyle} value={f.budgetLineId} onChange={e => setF({ ...f, budgetLineId: e.target.value })}>
              <option value="">{data.budgetLines.length ? "Choose a line" : "No budget lines yet: add them in Budget"}</option>
              {data.budgetLines.map(l => <option key={l.id} value={l.id}>{lineLabel(l)}</option>)}
            </select>
          </label>
          <label className="flex flex-col text-xs gap-1">Notes<textarea rows={2} style={inputStyle} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
        </fieldset>

        {b && (
          <section className="flex flex-col gap-1" aria-label="Quotes">
            <h3 className="nl-caps m-0">Quotes</h3>
            {!b.quotes.length && <p className="text-sm m-0" style={{ color: "var(--nl-text-muted)" }}>No quotes yet.</p>}
            {[...b.quotes].sort((x, y) => x.amount - y.amount).map(q => (
              <div key={q.id} className="flex items-center gap-2 text-sm py-1" style={{ borderTop: "1px solid var(--nl-border)" }}>
                <span className="flex-1">{q.supplierName ?? rowsName(q, b)}{q.note && <span style={{ color: "var(--nl-text-muted)" }}> · {q.note}</span>}</span>
                {q.chosen && <Chip tone="good">Chosen</Chip>}
                <span className="tabular-nums">{money(q.amount)}</span>
                {canEdit && !locked && !q.chosen && <Button kind="outline" onClick={() => void send(`${base}/${b.id}/quotes/${q.id}`, "PUT").then(ok => ok && onClose())}>Choose</Button>}
                {canEdit && !q.chosen && <button type="button" className="nl-focus text-xs" style={{ background: "none", border: 0, color: "var(--nl-text-muted)", cursor: "pointer" }} onClick={() => void send(`${base}/${b.id}/quotes/${q.id}`, "DELETE")}>Remove</button>}
              </div>
            ))}
            {canEdit && !locked && (
              <div className="grid gap-2 items-end mt-1" style={{ gridTemplateColumns: "2fr 1fr 1fr auto" }}>
                <SupplierPicker label="Quote from" value={quote.sup} onChange={s => setQuote(x => ({ ...x, sup: s }))} />
                <label className="flex flex-col text-xs gap-1">Price (£)<input type="number" min={0} step="0.01" style={inputStyle} value={quote.amount} onChange={e => setQuote(x => ({ ...x, amount: e.target.value }))} /></label>
                <label className="flex flex-col text-xs gap-1">Note<input style={inputStyle} value={quote.note} onChange={e => setQuote(x => ({ ...x, note: e.target.value }))} /></label>
                <Button kind="outline" onClick={async () => { if (await send(`${base}/${b.id}/quotes`, "POST", { supplierId: quote.sup?.supplierId, supplierName: quote.sup?.supplierName, amount: quote.amount, note: quote.note })) setQuote({ sup: null, amount: "", note: "" }); }}>Add quote</Button>
              </div>
            )}
          </section>
        )}

        <div className="flex flex-wrap gap-2 justify-end">
          {b && canEdit && !locked && b.rawStatus !== "cancelled" && (
            <Button kind="outline" disabled={!b.supplier || b.amount == null || !(f.budgetLineId || b.budgetLineId)} title="Needs a supplier, a price and a budget line"
              onClick={async () => { if (await send(`${base}/${b.id}/po`, "POST", { budgetLineId: f.budgetLineId || b.budgetLineId })) onClose(); }}>Raise PO</Button>
          )}
          {b && canEdit && (locked
            ? b.rawStatus !== "cancelled" && <Button kind="outline" onClick={async () => { if (await send(`${base}/${b.id}`, "PUT", { status: "cancelled" })) onClose(); }}>Mark cancelled</Button>
            : <Button kind="outline" onClick={async () => { if (await send(`${base}/${b.id}`, "DELETE")) onClose(); }}>Remove</Button>)}
          <Button kind="outline" onClick={onClose}>{canEdit ? "Cancel" : "Close"}</Button>
          {canEdit && <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>}
        </div>
      </form>
    </Modal>
  );
}
