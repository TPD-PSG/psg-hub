"use client";

// Events stage 4.1 (mock-up "Client funds"): received, paid out, held, committed, available; the fund statement;
// funds calls; supplier invoices to pay (the client approves any over the event's limit, nothing is paid until the
// funds are held); after the event, the reconciliation. Client money only: kept apart from PSG's, not in Sage yet.
import { useEffect, useState } from "react";
import { Download, Paperclip, Plus } from "lucide-react";
import { Button, Chip, Panel, StatTile } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { gbp, type Tone } from "@/lib/eventFundsCore";
import { inputStyle } from "../eventUi";

type Show = { label: string; tone: Tone };
type Call = { id: number; label: string; amount: number; dueKind: string; dueDate: string | null; due: string; status: string; show: Show; receivedAt: string | null; receivedAmount: number | null; reference: string | null };
type Pay = { id: number; kind: string; supplierId: number | null; payee: string; what: string | null; reference: string | null; amount: number; dueDate: string | null; status: string; show: Show; clientOkAt: string | null; clientOkBy: string | null; paidAt: string | null; paidRef: string | null; notes: string | null; files: { id: number; kind: string; name: string }[] };
type Data = {
  canEdit: boolean; canSetLimit: boolean; limit: number; ended: boolean;
  totals: { received: number; paidOut: number; suppliersPaid: number; held: number; committed: number; available: number };
  statement: { at: string; what: string; in: number; out: number; balance: number; paymentId?: number }[];
  calls: Call[]; payments: Pay[];
  reconciliation: { allPaid: boolean; open: number; signedOff: boolean; outcome: { kind: "refund" | "shortfall" | "even"; amount: number; label: string } };
  signedOff: { at: string; by: string } | null;
  suppliers: { supplierId: number | null; name: string; what: string }[];
};
const muted = { color: "var(--nl-text-muted)" } as const;
const line = { borderTop: "1px solid var(--nl-border)" } as const;
const dm = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });
const toDataUrl = (file: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(file); });
const pounds = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;
const chip = (s: Show) => (s.tone === "plain" ? <Chip>{s.label}</Chip> : <Chip tone={s.tone}>{s.label}</Chip>);
const link = { background: "none", border: 0, padding: 0, color: "var(--nl-text)", cursor: "pointer", fontWeight: 600, textAlign: "left" } as const;

export default function FundsPanel({ eventId }: { eventId: number }) {
  const base = `/api/event-records/${eventId}/funds`;
  const [d, setD] = useState<Data | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [modal, setModal] = useState<null | { kind: "call" } | { kind: "pay"; refund?: boolean; amount?: number } | { kind: "open"; id: number } | { kind: "receive"; id: number }>(null);
  useEffect(() => {
    fetch(base).then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setMsg(j.error ?? "Couldn't load client funds"); }).catch(() => null);
  }, [base]);
  async function call(url: string, method: string, body?: unknown): Promise<boolean> {
    setMsg(null);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "That didn't save"); return false; }
    setD(j);
    return true;
  }
  if (!d) return <Panel title="Client funds"><p className="text-sm m-0" style={muted}>{msg ?? "Loading…"}</p></Panel>;
  const t = d.totals;
  const open = modal?.kind === "open" ? d.payments.find(p => p.id === modal.id) ?? null : null;
  const receiving = modal?.kind === "receive" ? d.calls.find(c => c.id === modal.id) ?? null : null;
  const live = d.payments.filter(p => p.status !== "paid");

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(128px, 1fr))" }}>
        <StatTile label="Received" value={pounds(t.received)} line="from the client" />
        <StatTile label="Paid out" value={pounds(t.paidOut)} line={`to ${t.suppliersPaid} supplier${t.suppliersPaid === 1 ? "" : "s"}`} />
        <StatTile label="Held" value={pounds(t.held)} line="client money" />
        <StatTile label="Committed" value={pounds(t.committed)} line="invoices to pay" />
        <StatTile label="Available" value={pounds(t.available)} line="held less committed" tone={t.available < 0 ? "bad" : undefined} />
      </div>
      {msg && !modal && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{msg}</p>}

      <Panel title="Fund statement">
        <div className="flex gap-2 mb-2"><a href={`${base}?csv=1`}><Button kind="outline" icon={Download}>Export</Button></a><span className="text-xs self-center" style={muted}>The client sees the statement and its receipts in their client login.</span></div>
        {d.statement.length === 0 ? <p className="text-sm m-0" style={muted}>Nothing in or out yet.</p> : (
          <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
            <thead><tr className="nl-caps text-left">{["Date", "What", "In", "Out", "Balance"].map(h => <th key={h} className={`py-1 pr-2 font-normal ${h === "Date" || h === "What" ? "" : "text-right"}`}>{h}</th>)}</tr></thead>
            <tbody>{d.statement.map((s, i) => {
              const p = s.paymentId ? d.payments.find(x => x.id === s.paymentId) : null;
              return (
                <tr key={i} style={line}>
                  <td className="py-2 pr-2 whitespace-nowrap">{dm(s.at)}</td>
                  <td className="py-2 pr-2">{s.what}{p && p.files.length > 0 && <span className="text-xs" style={muted}>{` · ${p.files.length} file${p.files.length === 1 ? "" : "s"}`}</span>}{p && p.files.length === 0 && <span className="text-xs" style={{ color: "var(--nl-warn)" }}> · no invoice or receipt yet</span>}</td>
                  <td className="py-2 pr-2 text-right">{s.in ? gbp(s.in) : "—"}</td>
                  <td className="py-2 pr-2 text-right">{s.out ? gbp(s.out) : "—"}</td>
                  <td className="py-2 pr-2 text-right font-semibold">{gbp(s.balance)}</td>
                </tr>
              );
            })}</tbody>
          </table>
        )}
        <p className="text-xs m-0 mt-2" style={muted}>Every payment has its supplier invoice and receipt attached.</p>
      </Panel>

      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
        <Panel title="Funds calls">
          {d.canEdit && <div className="flex justify-end mb-2"><Button icon={Plus} onClick={() => setModal({ kind: "call" })}>Funds call</Button></div>}
          {d.calls.length === 0 ? <p className="text-sm m-0" style={muted}>No funds calls yet.</p> : (
            <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
              <thead><tr className="nl-caps text-left"><th className="py-1 font-normal">Call</th><th className="py-1 font-normal">Due</th><th className="py-1 font-normal">Status</th></tr></thead>
              <tbody>{d.calls.map(c => (
                <tr key={c.id} style={line}>
                  <td className="py-2 pr-2"><span className="font-semibold">{c.label}</span>{` · ${gbp(c.receivedAmount ?? c.amount)}`}</td>
                  <td className="py-2 pr-2">{c.due}</td>
                  <td className="py-2">
                    <div className="flex flex-wrap items-center gap-1">{chip(c.show)}
                      {d.canEdit && c.status === "draft" && <button type="button" className="text-xs" style={{ ...link, fontWeight: 500, color: "var(--nl-accent)" }} onClick={() => void call(`${base}/calls/${c.id}`, "PUT", { status: "sent" })}>Mark sent</button>}
                      {d.canEdit && c.status !== "received" && <button type="button" className="text-xs" style={{ ...link, fontWeight: 500, color: "var(--nl-accent)" }} onClick={() => setModal({ kind: "receive", id: c.id })}>Received…</button>}
                      {d.canEdit && c.status !== "received" && <button type="button" className="text-xs" style={{ ...link, fontWeight: 500, ...muted }} onClick={() => { if (window.confirm(`Take ${c.label} off?`)) void call(`${base}/calls/${c.id}`, "DELETE"); }}>Remove</button>}
                    </div>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </Panel>

        <Panel title="Supplier invoices to pay">
          {d.canEdit && <div className="flex justify-end mb-2"><Button icon={Plus} onClick={() => setModal({ kind: "pay" })}>Supplier invoice</Button></div>}
          {live.length === 0 ? <p className="text-sm m-0" style={muted}>Nothing waiting to be paid.</p> : (
            <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
              <thead><tr className="nl-caps text-left"><th className="py-1 font-normal">Supplier</th><th className="py-1 pr-3 font-normal text-right">Amount</th><th className="py-1 font-normal">Status</th></tr></thead>
              <tbody>{live.map(p => (
                <tr key={p.id} style={line}>
                  <td className="py-2 pr-2"><button type="button" className="nl-focus" style={link} onClick={() => setModal({ kind: "open", id: p.id })}>{p.payee}</button><div className="text-xs" style={muted}>{[p.what, p.reference ? `inv ${p.reference}` : null].filter(Boolean).join(" · ")}</div></td>
                  <td className="py-2 pr-3 text-right whitespace-nowrap">{gbp(p.amount)}</td>
                  <td className="py-2">{chip(p.show)}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
          <div className="flex flex-wrap items-center gap-2 mt-2 text-xs" style={muted}>
            <span>{`The client approves anything over ${gbp(d.limit)}. Not paid until funds are held.`}</span>
            {d.canSetLimit && <button type="button" style={{ ...link, fontWeight: 500, color: "var(--nl-accent)" }} onClick={() => { const v = window.prompt("The client approves supplier invoices over (£):", String(d.limit)); if (v != null && v.trim()) void call(base, "PUT", { limit: Number(v.replace(/[£,\s]/g, "")) }); }}>Change limit</button>}
          </div>
        </Panel>
      </div>

      <Panel title="After the event">
        <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
          <tbody>
            <tr style={line}><td className="py-2 pr-2 font-semibold" style={{ width: "34%" }}>Final reconciliation</td><td className="py-2">{d.reconciliation.allPaid ? "All invoices paid" : `${d.reconciliation.open} invoice${d.reconciliation.open === 1 ? "" : "s"} still to pay`}{" · "}{d.signedOff ? `statement signed off by ${d.signedOff.by}, ${dm(d.signedOff.at)}` : "statement not signed off"}</td>
              <td className="py-2 text-right">{d.canEdit && (d.signedOff ? <Button kind="outline" onClick={() => void call(base, "PUT", { signOff: null })}>Undo sign-off</Button> : <Button kind="outline" disabled={!d.reconciliation.allPaid} onClick={() => { const by = window.prompt("Who signed the statement off for the client, and how? (e.g. Sam Smith by email)"); if (by?.trim()) void call(base, "PUT", { signOff: { by } }); }}>Record sign-off</Button>)}</td></tr>
            <tr style={line}><td className="py-2 pr-2 font-semibold">{d.reconciliation.outcome.kind === "shortfall" ? "Shortfall" : "Unspent balance"}</td><td className="py-2">{d.ended ? d.reconciliation.outcome.label : `After the event: unspent money goes back to the client, a shortfall becomes a final funds call (${d.reconciliation.outcome.label.toLowerCase()} as it stands)`}</td>
              <td className="py-2 text-right">{d.canEdit && d.ended && d.reconciliation.outcome.kind === "refund" && <Button kind="outline" onClick={() => setModal({ kind: "pay", refund: true, amount: d.reconciliation.outcome.amount })}>Refund the client</Button>}
                {d.canEdit && d.ended && d.reconciliation.outcome.kind === "shortfall" && <Button kind="outline" onClick={() => void call(base, "POST", { call: { label: "Final funds call", amount: d.reconciliation.outcome.amount, dueDate: new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10) } })}>Raise the final call</Button>}</td></tr>
          </tbody>
        </table>
        <p className="text-xs m-0 mt-2" style={muted}>Client money is kept apart from PSG money: held in a separate client account and paid out as the client&apos;s agent, at cost. It is not PSG income, and it isn&apos;t sent to Sage yet. PSG&apos;s management fee is invoiced separately.</p>
      </Panel>

      {modal?.kind === "call" && <CallModal msg={msg} onClose={() => { setModal(null); setMsg(null); }} onSave={async b => { if (await call(base, "POST", { call: b })) setModal(null); }} />}
      {modal?.kind === "pay" && <PayModal d={d} refund={modal.refund} amount={modal.amount} msg={msg} onClose={() => { setModal(null); setMsg(null); }} onSave={async (b, file) => { if (await call(base, "POST", { payment: b, file })) setModal(null); }} />}
      {receiving && <ReceiveModal c={receiving} msg={msg} onClose={() => { setModal(null); setMsg(null); }} onSave={async b => { if (await call(`${base}/calls/${receiving.id}`, "PUT", { status: "received", ...b })) setModal(null); }} />}
      {open && <OpenPay p={open} d={d} base={base} eventBase={base} msg={msg} call={call} onClose={() => { setModal(null); setMsg(null); }} />}
    </div>
  );
}

function Err({ msg }: { msg: string | null }) { return msg ? <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{msg}</p> : null; }

function CallModal({ msg, onClose, onSave }: { msg: string | null; onClose: () => void; onSave: (b: Record<string, unknown>) => void }) {
  const [f, setF] = useState({ label: "", amount: "", dueKind: "date", dueDate: "" });
  return (
    <Modal title="Funds call" onClose={onClose}>
      <form className="nl-scope flex flex-col gap-3" onSubmit={e => { e.preventDefault(); onSave({ ...f, dueDate: f.dueKind === "date" ? f.dueDate || null : null }); }}>
        <div className="grid gap-2" style={{ gridTemplateColumns: "2fr 1fr" }}>
          <label className="flex flex-col text-xs gap-1">Call<input style={inputStyle} value={f.label} onChange={e => setF({ ...f, label: e.target.value })} placeholder="Call 1" required /></label>
          <label className="flex flex-col text-xs gap-1">Amount (£)<input inputMode="decimal" style={inputStyle} value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} required /></label>
        </div>
        <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <label className="flex flex-col text-xs gap-1">Due<select style={inputStyle} value={f.dueKind} onChange={e => setF({ ...f, dueKind: e.target.value })}><option value="on_booking">On booking</option><option value="date">By a date</option></select></label>
          {f.dueKind === "date" && <label className="flex flex-col text-xs gap-1">Date<input type="date" style={inputStyle} value={f.dueDate} onChange={e => setF({ ...f, dueDate: e.target.value })} /></label>}
        </div>
        <Err msg={msg} />
        <div className="flex gap-2 justify-end"><Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit">Add</Button></div>
      </form>
    </Modal>
  );
}

function ReceiveModal({ c, msg, onClose, onSave }: { c: Call; msg: string | null; onClose: () => void; onSave: (b: Record<string, unknown>) => void }) {
  const [f, setF] = useState({ receivedAmount: String(c.amount), receivedAt: new Date().toISOString().slice(0, 10), reference: c.reference ?? "" });
  return (
    <Modal title={`${c.label} received`} onClose={onClose}>
      <form className="nl-scope flex flex-col gap-3" onSubmit={e => { e.preventDefault(); onSave(f); }}>
        <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <label className="flex flex-col text-xs gap-1">Amount in (£)<input inputMode="decimal" style={inputStyle} value={f.receivedAmount} onChange={e => setF({ ...f, receivedAmount: e.target.value })} required /></label>
          <label className="flex flex-col text-xs gap-1">Date<input type="date" style={inputStyle} value={f.receivedAt} onChange={e => setF({ ...f, receivedAt: e.target.value })} required /></label>
        </div>
        <label className="flex flex-col text-xs gap-1">Bank reference<input style={inputStyle} value={f.reference} onChange={e => setF({ ...f, reference: e.target.value })} /></label>
        <Err msg={msg} />
        <div className="flex gap-2 justify-end"><Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit">Mark received</Button></div>
      </form>
    </Modal>
  );
}

function PayModal({ d, refund, amount, msg, onClose, onSave }: { d: Data; refund?: boolean; amount?: number; msg: string | null; onClose: () => void; onSave: (b: Record<string, unknown>, file: { name: string; dataUrl: string } | null) => void }) {
  const [f, setF] = useState({ supplier: "", payee: refund ? "Refund to the client" : "", what: refund ? "Unspent balance" : "", reference: "", amount: amount ? String(amount) : "", dueDate: "" });
  const [file, setFile] = useState<{ name: string; dataUrl: string } | null>(null);
  const pick = d.suppliers.find(s => `${s.supplierId ?? ""}|${s.name}` === f.supplier);
  return (
    <Modal title={refund ? "Refund the client" : "Supplier invoice"} onClose={onClose}>
      <form className="nl-scope flex flex-col gap-3" onSubmit={e => { e.preventDefault(); onSave({ kind: refund ? "refund" : "supplier", supplierId: pick?.supplierId ?? null, payee: pick?.name ?? f.payee, what: f.what || pick?.what || null, reference: f.reference, amount: f.amount, dueDate: f.dueDate || null }, file); }}>
        {!refund && d.suppliers.length > 0 && <label className="flex flex-col text-xs gap-1">Supplier booked on the event<select style={inputStyle} value={f.supplier} onChange={e => setF({ ...f, supplier: e.target.value })}><option value="">Someone else…</option>{d.suppliers.map(s => <option key={`${s.supplierId}|${s.name}`} value={`${s.supplierId ?? ""}|${s.name}`}>{`${s.name} · ${s.what}`}</option>)}</select></label>}
        {!pick && <label className="flex flex-col text-xs gap-1">{refund ? "Paid to" : "Supplier"}<input style={inputStyle} value={f.payee} onChange={e => setF({ ...f, payee: e.target.value })} required /></label>}
        <div className="grid gap-2" style={{ gridTemplateColumns: "2fr 1fr" }}>
          <label className="flex flex-col text-xs gap-1">What for<input style={inputStyle} value={f.what} onChange={e => setF({ ...f, what: e.target.value })} placeholder="Deposit, balance…" /></label>
          {!refund && <label className="flex flex-col text-xs gap-1">Invoice no.<input style={inputStyle} value={f.reference} onChange={e => setF({ ...f, reference: e.target.value })} /></label>}
        </div>
        <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <label className="flex flex-col text-xs gap-1">Amount (£)<input inputMode="decimal" style={inputStyle} value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} required /></label>
          <label className="flex flex-col text-xs gap-1">{refund ? "Pay by" : "Due"}<input type="date" style={inputStyle} value={f.dueDate} onChange={e => setF({ ...f, dueDate: e.target.value })} /></label>
        </div>
        {!refund && <label className="flex flex-col text-xs gap-1">The invoice (PDF or picture)<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={async e => { const x = e.target.files?.[0]; setFile(x ? { name: x.name, dataUrl: await toDataUrl(x) } : null); }} /></label>}
        {!refund && Number(f.amount) > d.limit && <p className="text-xs m-0" style={{ color: "var(--nl-warn)" }}>{`Over ${gbp(d.limit)}: it waits for the client to approve.`}</p>}
        <Err msg={msg} />
        <div className="flex gap-2 justify-end"><Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit">Add</Button></div>
      </form>
    </Modal>
  );
}

function OpenPay({ p, d, base, msg, call, onClose }: { p: Pay; d: Data; base: string; eventBase: string; msg: string | null; call: (url: string, method: string, body?: unknown) => Promise<boolean>; onClose: () => void }) {
  const url = `${base}/payments/${p.id}`;
  const [paidAt, setPaidAt] = useState(new Date().toISOString().slice(0, 10));
  const [paidRef, setPaidRef] = useState("");
  const attach = async (kind: "invoice" | "receipt", x: File | undefined) => { if (x) await call(url, "PUT", { kind, file: { name: x.name, dataUrl: await toDataUrl(x) } }); };
  return (
    <Modal title={`${p.payee} · ${gbp(p.amount)}`} onClose={onClose}>
      <div className="nl-scope flex flex-col gap-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">{chip(p.show)}<span style={muted}>{[p.what, p.reference ? `inv ${p.reference}` : null].filter(Boolean).join(" · ")}</span></div>
        {p.clientOkBy && <p className="m-0 text-xs" style={muted}>{`Client approved: ${p.clientOkBy}${p.clientOkAt ? `, ${dm(p.clientOkAt)}` : ""}`}</p>}
        <div className="flex flex-col gap-1">
          <span className="nl-caps">Invoice and receipt</span>
          {p.files.length === 0 ? <span style={muted}>None attached yet.</span> : p.files.map(f => <a key={f.id} href={`${base}/files/${f.id}`} target="_blank" rel="noreferrer" className="flex items-center gap-1" style={{ color: "var(--nl-accent)" }}><Paperclip size={14} />{`${f.kind === "receipt" ? "Receipt" : "Invoice"}: ${f.name}`}</a>)}
          {d.canEdit && (
            <div className="flex flex-wrap gap-3 text-xs mt-1">
              <label className="flex items-center gap-1">Add invoice<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={e => void attach("invoice", e.target.files?.[0])} /></label>
              <label className="flex items-center gap-1">Add receipt<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={e => void attach("receipt", e.target.files?.[0])} /></label>
            </div>
          )}
        </div>
        {d.canEdit && p.status === "client" && (
          <div className="flex flex-col gap-1"><span className="nl-caps">Waiting for the client</span><span className="text-xs" style={muted}>{`Over ${gbp(d.limit)}. The client approves it from their login (they've been told). If they approved it another way, record it here.`}</span>
            <div><Button kind="outline" onClick={() => { const by = window.prompt("Who approved it for the client, and how? (e.g. Sam Smith by email)"); if (by?.trim()) void call(url, "PUT", { do: "clientOk", by }); }}>Record the client&apos;s approval</Button></div></div>
        )}
        {d.canEdit && p.status === "approved" && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col text-xs gap-1">Paid on<input type="date" style={inputStyle} value={paidAt} onChange={e => setPaidAt(e.target.value)} /></label>
            <label className="flex flex-col text-xs gap-1" style={{ flex: 1 }}>Payment reference<input style={inputStyle} value={paidRef} onChange={e => setPaidRef(e.target.value)} /></label>
            <Button onClick={async () => { if (await call(url, "PUT", { do: "pay", paidAt, paidRef })) onClose(); }}>Mark paid</Button>
          </div>
        )}
        {d.canEdit && p.status === "approved" && <p className="text-xs m-0" style={muted}>{`Held now: ${gbp(d.totals.held)}. It can only be paid if the funds are held.`}</p>}
        <Err msg={msg} />
        <div className="flex gap-2 justify-end">
          {d.canEdit && p.status !== "paid" && p.status !== "rejected" && <Button kind="outline" onClick={async () => { if (window.confirm("Reject this invoice?") && (await call(url, "PUT", { do: "reject" }))) onClose(); }}>Reject</Button>}
          {d.canEdit && p.status !== "paid" && <Button kind="outline" onClick={async () => { if (window.confirm("Take this off?") && (await call(url, "DELETE"))) onClose(); }}>Remove</Button>}
          <Button kind="outline" onClick={onClose}>Close</Button>
        </div>
      </div>
    </Modal>
  );
}
