"use client";
// Repeating invoices (13 Dec 2026, Toby): e.g. monthly storage. On each date the Hub makes the draft in
// Sales and tells Finance, who check, number and send it.
import SearchSelect from "@/components/SearchSelect";
import { useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { EVERY, type Every } from "@/lib/recurringCore";
import { useFinanceViewOnly } from "./viewOnly";

type Line = { description: string; quantity: number; unitPrice: number; vatRate: number };
type Rec = { id: number; client: { id: number; name: string }; description: string; reference: string | null; lines: Line[]; every: Every; nextDate: string; endDate: string | null; active: boolean; made: number; lastMadeAt: string | null; notes: string | null;
  invoices: { id: number; number: string | null; issueDate: string | null; status: string }[] };
type Form = { id?: number; clientId: string; description: string; reference: string; every: Every; nextDate: string; endDate: string; lines: { description: string; quantity: string; unitPrice: string; vatRate: string }[] };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const inp = "w-full rounded px-2 py-1.5 text-sm text-white border";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const blankLine = () => ({ description: "", quantity: "1", unitPrice: "", vatRate: "20" });
const r2 = (n: number) => Math.round(n * 100) / 100;
const totalOf = (ls: Line[]) => r2(ls.reduce((s, l) => s + l.quantity * l.unitPrice * (1 + l.vatRate / 100), 0));
const errOf = async (r: Response) => (await r.json().catch(() => ({}))).error ?? "That didn't work";

export default function RecurringTab() {
  const viewOnly = useFinanceViewOnly();
  const [list, setList] = useState<Rec[] | null>(null);
  const [clients, setClients] = useState<{ id: number; name: string }[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);
  const reload = () => setTick(t => t + 1);

  useEffect(() => {
    let live = true;
    fetch("/api/finance/recurring", { cache: "no-store" }).then(r => r.ok ? r.json() : []).then(j => { if (live) setList(Array.isArray(j) ? j : []); }).catch(() => { if (live) setList([]); });
    return () => { live = false; };
  }, [tick]);
  useEffect(() => {
    if (!form || clients.length) return;
    fetch("/api/clients").then(r => r.ok ? r.json() : []).then((j: { id: number; name: string }[]) => setClients(Array.isArray(j) ? j.map(c => ({ id: c.id, name: c.name })).sort((a, b) => a.name.localeCompare(b.name)) : [])).catch(() => {});
  }, [form, clients.length]);

  const start = (r?: Rec) => {
    setErr("");
    setForm(r
      ? { id: r.id, clientId: String(r.client.id), description: r.description, reference: r.reference ?? "", every: r.every, nextDate: r.nextDate.slice(0, 10), endDate: r.endDate?.slice(0, 10) ?? "",
          lines: r.lines.map(l => ({ description: l.description, quantity: String(l.quantity), unitPrice: String(l.unitPrice), vatRate: String(l.vatRate) })) }
      : { clientId: "", description: "", reference: "", every: "month", nextDate: new Date().toISOString().slice(0, 10), endDate: "", lines: [blankLine()] });
  };
  async function save() {
    if (!form) return;
    const body = { clientId: Number(form.clientId), description: form.description, reference: form.reference, every: form.every, nextDate: form.nextDate, endDate: form.endDate || null,
      lines: form.lines.filter(l => l.description.trim()).map(l => ({ description: l.description, quantity: Number(l.quantity), unitPrice: Number(l.unitPrice), vatRate: Number(l.vatRate) })) };
    const r = await fetch(form.id ? `/api/finance/recurring/${form.id}` : "/api/finance/recurring", { method: form.id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) { setErr(await errOf(r)); return; }
    setForm(null); reload();
  }
  async function act(r: Rec, what: "pause" | "resume" | "now" | "delete") {
    if (what === "delete" && !(await confirmDialog(`Delete the repeating invoice for ${r.client.name}? No more drafts are made. The invoices it made stay.`, { danger: true, confirmLabel: "Delete" }))) return;
    if (what === "now" && !(await confirmDialog(`Make an extra draft for ${r.client.name} today? Its schedule doesn't change.`, { confirmLabel: "Make it" }))) return;
    const res = what === "delete" ? await fetch(`/api/finance/recurring/${r.id}`, { method: "DELETE" })
      : what === "now" ? await fetch(`/api/finance/recurring/${r.id}/run`, { method: "POST" })
      : await fetch(`/api/finance/recurring/${r.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active: what === "resume" }) });
    if (!res.ok) { await alertDialog(await errOf(res)); return; }
    if (what === "now") await alertDialog("The draft is in Sales, ready to check, number and send.");
    reload();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm max-w-2xl" style={muted}>Invoices that go out on a schedule, like monthly storage. On each date the Hub makes the draft in <b className="text-white">Sales</b> and tells Finance, who check, number and send it.</p>
        {!viewOnly && !form && <button type="button" onClick={() => start()} className="px-3 py-1.5 rounded text-sm font-medium text-white" style={{ backgroundColor: "var(--psg-blue)" }}>+ Repeating invoice</button>}
      </div>

      {form && (
        <section className="rounded-lg border p-4 space-y-3" style={card} aria-label={form.id ? "Change the repeating invoice" : "New repeating invoice"}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs" style={muted}>Client<SearchSelect className={inp} style={inpStyle} listStyle={{ ...inpStyle, color: "#fff" }} value={String(form.clientId ?? "")} placeholder="Type a client's name" options={clients.map(c => ({ value: String(c.id), label: c.name }))} onChange={v => setForm({ ...form, clientId: v })} /></label>
            <label className="text-xs" style={muted}>Description<input className={inp} style={inpStyle} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="e.g. Storage, Unit 2 bay 4" /></label>
            <label className="text-xs" style={muted}>How often<select className={inp} style={inpStyle} value={form.every} onChange={e => setForm({ ...form, every: e.target.value as Every })}>
              {(Object.keys(EVERY) as Every[]).map(k => <option key={k} value={k}>{EVERY[k]}</option>)}
            </select></label>
            <label className="text-xs" style={muted}>Their PO / Order No (optional)<input className={inp} style={inpStyle} value={form.reference} onChange={e => setForm({ ...form, reference: e.target.value })} /></label>
            <label className="text-xs" style={muted}>Next one made on<input type="date" className={inp} style={inpStyle} value={form.nextDate} onChange={e => setForm({ ...form, nextDate: e.target.value })} /></label>
            <label className="text-xs" style={muted}>Last one (optional)<input type="date" className={inp} style={inpStyle} value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} /></label>
          </div>
          <div className="space-y-2">
            <p className="text-xs" style={muted}>Lines on each invoice</p>
            {form.lines.map((l, i) => (
              <div key={i} className="grid gap-2 grid-cols-[1fr_4rem_6rem_4rem_auto] items-end">
                <input aria-label={`Line ${i + 1} description`} className={inp} style={inpStyle} value={l.description} placeholder="What it's for" onChange={e => setForm({ ...form, lines: form.lines.map((x, j) => j === i ? { ...x, description: e.target.value } : x) })} />
                <input aria-label={`Line ${i + 1} quantity`} type="number" step="any" className={inp} style={inpStyle} value={l.quantity} onChange={e => setForm({ ...form, lines: form.lines.map((x, j) => j === i ? { ...x, quantity: e.target.value } : x) })} />
                <input aria-label={`Line ${i + 1} price each (£)`} type="number" step="0.01" className={inp} style={inpStyle} value={l.unitPrice} placeholder="£ each" onChange={e => setForm({ ...form, lines: form.lines.map((x, j) => j === i ? { ...x, unitPrice: e.target.value } : x) })} />
                <input aria-label={`Line ${i + 1} VAT %`} type="number" step="any" className={inp} style={inpStyle} value={l.vatRate} onChange={e => setForm({ ...form, lines: form.lines.map((x, j) => j === i ? { ...x, vatRate: e.target.value } : x) })} />
                <button type="button" aria-label={`Remove line ${i + 1}`} disabled={form.lines.length === 1} onClick={() => setForm({ ...form, lines: form.lines.filter((_, j) => j !== i) })} className="text-xs text-red-400 disabled:opacity-30 pb-2">Remove</button>
              </div>
            ))}
            <button type="button" onClick={() => setForm({ ...form, lines: [...form.lines, blankLine()] })} className="text-xs text-blue-400">+ Line</button>
          </div>
          {err && <p role="alert" className="text-xs text-red-400">{err}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={save} className="px-3 py-1.5 rounded text-sm font-medium text-white" style={{ backgroundColor: "var(--psg-blue)" }}>Save</button>
            <button type="button" onClick={() => setForm(null)} className="px-3 py-1.5 rounded text-sm border" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
          </div>
        </section>
      )}

      {list === null ? <p className="text-sm" style={muted}>Loading…</p> : !list.length ? <p className="text-sm" style={muted}>No repeating invoices yet.</p> : (
        <ul className="space-y-2">
          {list.map(r => (
            <li key={r.id} className="rounded-lg border p-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" style={{ ...card, opacity: r.active ? 1 : 0.6 }}>
              <span className="text-white font-medium">{r.client.name}</span>
              <span style={muted}>{r.description} · {fmtMoney(totalOf(r.lines))} inc VAT · {EVERY[r.every]?.toLowerCase()}</span>
              <span style={muted}>{r.active ? <>Next: <span className="text-white">{fmtDate(r.nextDate)}</span></> : "Paused"}{r.endDate ? ` · last ${fmtDate(r.endDate)}` : ""} · {r.made} made</span>
              {!viewOnly && (
                <span className="ml-auto flex gap-3 text-xs">
                  <button type="button" onClick={() => start(r)} className="text-blue-400">Change</button>
                  <button type="button" onClick={() => act(r, "now")} className="text-blue-400">Make one now</button>
                  <button type="button" onClick={() => act(r, r.active ? "pause" : "resume")} style={muted}>{r.active ? "Pause" : "Start again"}</button>
                  <button type="button" onClick={() => act(r, "delete")} className="text-red-400">Delete</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
