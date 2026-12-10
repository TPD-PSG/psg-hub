// Finance (6 Dec 2026): Sales or Purchase invoices, searched and filtered on the server 50 at a
// time, with totals for everything that matches, and "Names to link" for invoices whose client or
// supplier is only a typed name.
"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { fmtMoney as fmt } from "@/lib/format";
import { alertDialog } from "@/components/Dialogs";
import type { Invoice } from "./financeTypes";
import { inp, inpStyle } from "./financeTypes";
import InvoiceSettings from "./InvoiceSettings";
import InvoiceBulkBar from "./InvoiceBulkBar";

type Party = { id: number; name: string; also: string | null; email: string | null; termsDays: number | null };
type Loose = { party: string; count: number; total: number; suggestId: number | null };
type Result = { items: Invoice[]; total: number; more: boolean; sums: { net: number; vat: number; gross: number; unpaid: number } };
type Filters = { q: string; status: string; entityId: string; partyId: string; from: string; to: string; sort: string };
const NONE: Filters = { q: "", status: "all", entityId: "", partyId: "", from: "", to: "", sort: "newest" };

// Ticked invoices, for bulk actions (6 Dec 2026)
export type Pick = { picked: Set<number>; toggle: (id: number) => void; setAll: (on: boolean) => void };

type Props = {
  type: "sales" | "purchase";
  reloadKey: number;
  invStatuses: { key: string; label: string; color: string }[];
  onChanged: () => void;
  children: (items: Invoice[], filtered: boolean, pick: Pick) => ReactNode;
};

export default function InvoiceList({ type, reloadKey, invStatuses, onChanged, children }: Props) {
  const who = type === "sales" ? "client" : "supplier";
  const sp = useSearchParams();
  // A link can open the list filtered, e.g. /finance?tab=purchase&status=approval
  const [f, setF] = useState<Filters>(() => {
    const s = sp.get("status");
    return s && /^(approval|unpaid|part|overdue|credit|void)$/.test(s) ? { ...NONE, status: s } : NONE;
  });
  // what's typed; searched a moment after typing stops. A link can start it (the Supplier register, 10 Dec 2026)
  const [q, setQ] = useState(() => sp.get("q") ?? "");
  const [res, setRes] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [entities, setEntities] = useState<{ id: number; name: string; archived?: boolean }[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [loose, setLoose] = useState<Loose[]>([]);
  const [linking, setLinking] = useState(false);
  const [partyKey, setPartyKey] = useState(0);
  const [settings, setSettings] = useState(false);
  const [ticked, setTicked] = useState<Set<number>>(new Set());

  useEffect(() => { const t = setTimeout(() => setF(x => (x.q === q.trim() ? x : { ...x, q: q.trim() })), 300); return () => clearTimeout(t); }, [q]);

  useEffect(() => {
    let live = true;
    fetch("/api/entities").then(r => (r.ok ? r.json() : [])).then(l => { if (live && Array.isArray(l)) setEntities(l.filter((e: { archived?: boolean }) => !e.archived)); }).catch(() => {});
    return () => { live = false; };
  }, []);
  useEffect(() => {
    let live = true;
    fetch(`/api/finance/parties?type=${type}`).then(r => (r.ok ? r.json() : null)).then(d => { if (live && d) { setParties(d.parties ?? []); setLoose(d.unlinked ?? []); } }).catch(() => {});
    return () => { live = false; };
  }, [type, reloadKey, partyKey]);

  const qs = (skip: number) => {
    const p = new URLSearchParams({ type, sort: f.sort, skip: String(skip) });
    if (f.q) p.set("q", f.q);
    if (f.status !== "all") p.set("status", f.status);
    for (const k of ["entityId", "partyId", "from", "to"] as const) if (f[k]) p.set(k, f[k]);
    return p.toString();
  };
  useEffect(() => {
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- shows "Loading…" while a new search runs
    setLoading(true);
    fetch(`/api/invoices/search?${qs(0)}`).then(r => (r.ok ? r.json() : null)).then(d => { if (live) { setRes(d); setLoading(false); } }).catch(() => { if (live) setLoading(false); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, type, reloadKey]);

  async function more() {
    if (!res) return;
    setLoading(true);
    const d = await fetch(`/api/invoices/search?${qs(res.items.length)}`).then(r => (r.ok ? r.json() : null)).catch(() => null);
    setLoading(false);
    if (d) setRes({ ...d, items: [...res.items, ...d.items] });
  }

  const filtered = JSON.stringify({ ...f, sort: "newest" }) !== JSON.stringify(NONE);
  const set = (k: keyof Filters, v: string) => setF(x => ({ ...x, [k]: v }));
  const sel = "rounded px-2 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";

  // Only what's showing counts as ticked, so a new search never acts on invoices you can't see
  const picked = new Set((res?.items ?? []).filter(i => ticked.has(i.id)).map(i => i.id));
  const pick: Pick = {
    picked,
    toggle: id => setTicked(t => { const n = new Set(t); if (n.has(id)) n.delete(id); else n.add(id); return n; }),
    setAll: on => setTicked(on ? new Set((res?.items ?? []).map(i => i.id)) : new Set()),
  };

  return (
    <div className="space-y-3">
      {/* Search and filters */}
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={`Search ${who}, reference, description, show or amount…`} aria-label="Search invoices" className={`${sel} flex-1 min-w-[220px]`} style={inpStyle} />
        <select aria-label="Status" className={sel} style={inpStyle} value={f.status} onChange={e => set("status", e.target.value)}>
          <option value="all">Any status</option>
          <option value="unpaid">Not paid</option>
          <option value="part">Part paid</option>
          {invStatuses.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          {type === "sales" && <option value="credit">Credit notes</option>}
          {type === "purchase" && <option value="approval">Waiting for approval</option>}
        </select>
        <select aria-label={type === "sales" ? "Client" : "Supplier"} className={`${sel} max-w-[220px]`} style={inpStyle} value={f.partyId} onChange={e => set("partyId", e.target.value)}>
          <option value="">Any {who}</option>
          <option value="none">Not linked to a {who}</option>
          {parties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {entities.length > 1 && (
          <select aria-label="Company" className={sel} style={inpStyle} value={f.entityId} onChange={e => set("entityId", e.target.value)}>
            <option value="">Any company</option>
            {entities.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        )}
        <label className="flex items-center gap-1 text-xs" style={{ color: "var(--psg-muted)" }}>Issued
          <input type="date" aria-label="Issued from" className={sel} style={inpStyle} value={f.from} onChange={e => set("from", e.target.value)} />
          to
          <input type="date" aria-label="Issued to" className={sel} style={inpStyle} value={f.to} onChange={e => set("to", e.target.value)} />
        </label>
        <select aria-label="Order" className={sel} style={inpStyle} value={f.sort} onChange={e => set("sort", e.target.value)}>
          <option value="newest">Newest first</option>
          <option value="due">Due soonest</option>
          <option value="biggest">Biggest first</option>
        </select>
        {filtered && <button onClick={() => { setQ(""); setF(x => ({ ...NONE, sort: x.sort })); }} className="text-xs text-blue-400 hover:text-blue-300 px-1">Clear</button>}
        {type === "sales" && <button onClick={() => setSettings(true)} className="ml-auto text-xs border rounded px-2.5 py-1.5 hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Invoice settings</button>}
        {settings && <InvoiceSettings onClose={() => setSettings(false)} />}
      </div>

      {/* Totals for what matches */}
      {res && (
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm" style={{ color: "var(--psg-muted)" }} aria-live="polite">
          <span><span className="text-white font-medium">{res.total.toLocaleString("en-GB")}</span> invoice{res.total === 1 ? "" : "s"}{filtered ? " match" : ""}</span>
          <span>Net <span className="text-white">{fmt(res.sums.net)}</span></span>
          <span>VAT <span className="text-white">{fmt(res.sums.vat)}</span></span>
          <span>Total <span className="text-white font-medium">{fmt(res.sums.gross)}</span></span>
          <span>{type === "sales" ? "Still to come in" : "Still to pay"} <span className="font-medium" style={{ color: res.sums.unpaid ? "#f59e0b" : "var(--psg-muted)" }}>{fmt(res.sums.unpaid)}</span></span>
          {loading && <span>Loading…</span>}
        </div>
      )}

      {/* Names to link */}
      {loose.length > 0 && (
        <div className="rounded-lg border text-sm" style={{ borderColor: "rgba(245,158,11,0.35)", backgroundColor: "rgba(245,158,11,0.06)" }}>
          <button onClick={() => setLinking(v => !v)} className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left" aria-expanded={linking}>
            <span className="text-white">{loose.length} {who} name{loose.length === 1 ? "" : "s"} on {loose.reduce((s, l) => s + l.count, 0)} invoice{loose.reduce((s, l) => s + l.count, 0) === 1 ? "" : "s"} {loose.length === 1 ? "isn't" : "aren't"} linked to a {who} yet</span>
            <span className="text-xs text-blue-400">{linking ? "Hide" : "Link them"}</span>
          </button>
          {linking && (
            <div className="border-t divide-y" style={{ borderColor: "rgba(245,158,11,0.25)" }}>
              <p className="px-4 py-2 text-xs" style={{ color: "var(--psg-muted)" }}>Link each name once and every invoice under it follows. Linked invoices pick up the {who}&apos;s payment terms and show on their record.</p>
              {loose.map(l => <LinkRow key={l.party} type={type} who={who} l={l} parties={parties} onDone={() => { setPartyKey(k => k + 1); onChanged(); }} />)}
            </div>
          )}
        </div>
      )}

      {res && <InvoiceBulkBar type={type} picked={picked} items={res.items} query={qs(0)} onClear={() => setTicked(new Set())} onDone={onChanged} />}
      {res ? children(res.items, filtered, pick) : <div className="py-10 text-center text-sm" style={{ color: "var(--psg-muted)" }}>Loading…</div>}
      {res?.more && (
        <div className="text-center">
          <button onClick={more} disabled={loading} className="border px-4 py-2 rounded text-sm hover:bg-white/5 disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>
            Show more ({res.items.length} of {res.total.toLocaleString("en-GB")})
          </button>
        </div>
      )}
    </div>
  );
}

function LinkRow({ type, who, l, parties, onDone }: { type: string; who: string; l: Loose; parties: Party[]; onDone: () => void }) {
  const [pick, setPick] = useState(l.suggestId ? String(l.suggestId) : "");
  const [busy, setBusy] = useState(false);
  async function go(body: Record<string, unknown>) {
    setBusy(true);
    const r = await fetch("/api/finance/parties/link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, party: l.party, ...body }) });
    setBusy(false);
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't link it"); return; }
    onDone();
  }
  return (
    <div className="px-4 py-2 flex flex-wrap items-center gap-2">
      <div className="flex-1 min-w-[180px]">
        <span className="text-white">{l.party}</span>
        <span className="ml-2 text-xs" style={{ color: "var(--psg-muted)" }}>{l.count} invoice{l.count === 1 ? "" : "s"} · {fmt(l.total)}</span>
      </div>
      <select aria-label={`${who} for ${l.party}`} className={`${inp} !w-auto max-w-[240px] !py-1`} style={inpStyle} value={pick} onChange={e => setPick(e.target.value)}>
        <option value="">Pick the {who}…</option>
        {parties.map(p => <option key={p.id} value={p.id}>{p.name}{p.id === l.suggestId ? " (looks like it)" : ""}</option>)}
      </select>
      <button disabled={!pick || busy} onClick={() => go({ id: Number(pick) })} className="text-white px-3 py-1 rounded text-xs font-medium disabled:opacity-40" style={{ backgroundColor: "var(--psg-blue)" }}>Link</button>
      <button disabled={busy} onClick={() => go({ create: true })} className="border px-3 py-1 rounded text-xs hover:bg-white/5 disabled:opacity-40" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Add as a new {who}</button>
    </div>
  );
}
