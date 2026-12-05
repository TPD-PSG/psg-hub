"use client";
// Cash flow (5 Dec 2026): from each company's bank balance (typed in here), what's due in and out by
// week (13) or month (12), and the expected balance at the end of each. Click a figure to see what's
// in it. Regular items the Hub can't see (wages, rent, VAT) are added at the bottom. Companies that
// share a bank account (6 Dec 2026) have one balance and are shown together.
import { useCallback, useEffect, useState } from "react";
import { confirmDialog } from "@/components/Dialogs";
import { fmtDate, fmtMoney } from "@/lib/format";
import { IN_GROUPS, OUT_GROUPS } from "@/lib/cashFlow";

type P = { key: string; label: string; start: string; end: string; in: Record<string, number>; out: Record<string, number>; totalIn: number; totalOut: number; net: number; closing: number | null };
type Line = { date: string; amount: number; dir: "in" | "out"; group: string; label: string; entityId: number | null; link: string | null; period: string | null; overdue: boolean };
type Item = { id: number; entityId: number; entity: { name: string }; label: string; direction: "in" | "out"; amount: number; every: string; startDate: string; endDate: string | null };
type Data = {
  view: "week" | "month"; periods: P[]; opening: number | null; lowest: { key: string; label: string; closing: number } | null; lines: Line[];
  balances: { id: number; entityId: number; entity: string; amount: number; asOf: string; notes: string | null; setBy: { name: string } | null }[];
  missing: string[]; entities: { id: number; name: string; shortName: string | null; bankWithId: number | null }[]; items: Item[]; unassigned: number;
  banks: { id: number; name: string; label: string; memberIds: number[]; members: string[] }[]; bank: number | null; company: number | null;
};

const inp = "w-full rounded px-2.5 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const EVERY_LABEL: Record<string, string> = { once: "Once", week: "Weekly", month: "Monthly", quarter: "Quarterly" };
const whole = (n: number) => (n ? fmtMoney(n, { whole: true }) : "–");
const daysAgo = (d: string) => Math.round((Date.now() - new Date(d + "T00:00:00Z").getTime()) / 86400e3);

export default function CashFlowTab() {
  const [entity, setEntity] = useState("all");
  const [company, setCompany] = useState<string | null>(null); // one company inside a shared bank account
  const [view, setView] = useState<"week" | "month">("week");
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [cell, setCell] = useState<{ period: string; group: string | null; dir: "in" | "out" | null } | null>(null);

  const load = useCallback(async () => {
    const q = new URLSearchParams({ view, ...(entity === "all" ? {} : { entity }), ...(company ? { company } : {}) });
    const r = await fetch(`/api/finance/cash-flow?${q}`).catch(() => null);
    if (!r?.ok) { setErr("Couldn't load the cash flow."); return; }
    setErr(""); setData(await r.json());
  }, [view, entity, company]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the forecast when the company or view changes
  useEffect(() => { void load(); }, [load]);

  const shown = cell && data ? data.lines.filter(l => l.period === cell.period && (!cell.dir || l.dir === cell.dir) && (!cell.group || l.group === cell.group)) : [];
  const cellBtn = (p: P, value: number, group: string | null, dir: "in" | "out" | null, strong = false) => (
    <td key={p.key} className="px-2 py-1.5 text-right whitespace-nowrap">
      {value ? <button type="button" onClick={() => setCell({ period: p.key, group, dir })} className={`hover:underline ${strong ? "font-semibold text-white" : "text-white"}`}
        aria-label={`${group ?? (dir === "in" ? "Money in" : "Money out")}, ${p.label}: ${fmtMoney(value)}`}>{whole(value)}</button> : <span style={muted}>–</span>}
    </td>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Bank account">
          {[{ id: "all", name: "Whole group" }, ...(data?.banks ?? []).map(b => ({ id: String(b.id), name: b.label }))].map(e => (
            <button key={e.id} type="button" onClick={() => { setEntity(e.id); setCompany(null); setCell(null); }} aria-pressed={entity === e.id} className="px-3 py-1 rounded text-xs"
              style={{ backgroundColor: entity === e.id ? "rgba(91,141,239,0.2)" : "transparent", color: entity === e.id ? "#fff" : "var(--psg-muted)" }}>{e.name}</button>
          ))}
        </div>
        <div role="tablist" aria-label="Period" className="flex rounded-lg border overflow-hidden" style={{ borderColor: "var(--psg-card-border)" }}>
          {(["week", "month"] as const).map(v => (
            <button key={v} role="tab" aria-selected={view === v} type="button" onClick={() => { setView(v); setCell(null); }} className="px-3 py-1 text-xs" style={{ backgroundColor: view === v ? "var(--psg-blue)" : "transparent", color: view === v ? "#fff" : "var(--psg-muted)" }}>
              {v === "week" ? "13 weeks" : "12 months"}
            </button>
          ))}
        </div>
      </div>
      {(() => {
        const b = entity !== "all" ? data?.banks.find(x => String(x.id) === entity) : null;
        if (!b || b.memberIds.length < 2) return null;
        return (
          <div className="flex flex-wrap items-center gap-1 text-xs" role="group" aria-label="One company in this bank account">
            <span style={muted}>Just one company:</span>
            {[{ id: null as string | null, name: "All of them" }, ...b.memberIds.map((id, i) => ({ id: String(id), name: data!.entities.find(x => x.id === id)?.shortName || b.members[i] }))].map(x => (
              <button key={x.id ?? "all"} type="button" onClick={() => { setCompany(x.id); setCell(null); }} aria-pressed={company === x.id} className="px-2.5 py-1 rounded"
                style={{ backgroundColor: company === x.id ? "rgba(91,141,239,0.2)" : "transparent", color: company === x.id ? "#fff" : "var(--psg-muted)" }}>{x.name}</button>
            ))}
          </div>
        );
      })()}
      {err && <p className="text-sm text-red-400">{err}</p>}

      {data?.company != null && (
        <p className="text-xs" style={muted}>Only this company&apos;s own money in and out. It shares a bank account, so there&apos;s no balance here: pick &ldquo;All of them&rdquo; to see the account&apos;s balance.</p>
      )}
      {data && data.company == null && <Balances data={data} entity={entity} onSaved={() => void load()} />}

      {data && data.lowest && data.lowest.closing < 0 && (
        <p className="text-sm rounded-lg border p-3" style={{ ...card, color: "#f87171" }} role="alert">
          The balance is expected to go below zero: {fmtMoney(data.lowest.closing)} at the end of {data.lowest.label}.
        </p>
      )}

      {data && (
        <div className="rounded-lg border overflow-x-auto" style={card}>
          <table className="w-full text-sm">
            <thead><tr className="text-xs" style={muted}>
              <th className="px-3 py-2 text-left font-medium sticky left-0" style={card} scope="col"><span className="sr-only">Row</span></th>
              {data.periods.map((p, i) => <th key={p.key} className="px-2 py-2 text-right font-medium whitespace-nowrap" scope="col">{p.label}{i === 0 && <span className="block font-normal">+ anything late</span>}</th>)}
            </tr></thead>
            <tbody>
              {data.opening != null && (
                <tr className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                  <th scope="row" className="px-3 py-1.5 text-left font-medium text-white sticky left-0 whitespace-nowrap" style={card}>Bank at the start</th>
                  {data.periods.map((p, i) => <td key={p.key} className="px-2 py-1.5 text-right whitespace-nowrap" style={muted}>{whole(i === 0 ? data.opening! : data.periods[i - 1].closing ?? 0)}</td>)}
                </tr>
              )}
              <tr><th colSpan={data.periods.length + 1} scope="colgroup" className="px-3 pt-3 pb-1 text-left text-xs font-semibold uppercase tracking-wide" style={{ color: "rgb(74,222,128)" }}>Money in</th></tr>
              {IN_GROUPS.map(g => (
                <tr key={g}><th scope="row" className="px-3 py-1.5 text-left font-normal sticky left-0 whitespace-nowrap" style={{ ...card, ...muted }}>{g}</th>{data.periods.map(p => cellBtn(p, p.in[g], g, "in"))}</tr>
              ))}
              <tr className="border-t" style={{ borderColor: "var(--psg-card-border)" }}><th scope="row" className="px-3 py-1.5 text-left font-medium text-white sticky left-0 whitespace-nowrap" style={card}>Total in</th>{data.periods.map(p => cellBtn(p, p.totalIn, null, "in", true))}</tr>
              <tr><th colSpan={data.periods.length + 1} scope="colgroup" className="px-3 pt-3 pb-1 text-left text-xs font-semibold uppercase tracking-wide" style={{ color: "#f87171" }}>Money out</th></tr>
              {OUT_GROUPS.map(g => (
                <tr key={g}><th scope="row" className="px-3 py-1.5 text-left font-normal sticky left-0 whitespace-nowrap" style={{ ...card, ...muted }}>{g}</th>{data.periods.map(p => cellBtn(p, p.out[g], g, "out"))}</tr>
              ))}
              <tr className="border-t" style={{ borderColor: "var(--psg-card-border)" }}><th scope="row" className="px-3 py-1.5 text-left font-medium text-white sticky left-0 whitespace-nowrap" style={card}>Total out</th>{data.periods.map(p => cellBtn(p, p.totalOut, null, "out", true))}</tr>
              <tr className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                <th scope="row" className="px-3 py-1.5 text-left font-medium text-white sticky left-0 whitespace-nowrap" style={card}>Net</th>
                {data.periods.map(p => <td key={p.key} className="px-2 py-1.5 text-right whitespace-nowrap" style={{ color: p.net < 0 ? "#f87171" : p.net > 0 ? "rgb(74,222,128)" : "var(--psg-muted)" }}>{p.net ? (p.net > 0 ? "+" : "") + whole(p.net) : "–"}</td>)}
              </tr>
              {data.opening != null && (
                <tr className="border-t-2" style={{ borderColor: "var(--psg-card-border)" }}>
                  <th scope="row" className="px-3 py-2 text-left font-semibold text-white sticky left-0 whitespace-nowrap" style={card}>Bank at the end</th>
                  {data.periods.map(p => <td key={p.key} className="px-2 py-2 text-right font-semibold whitespace-nowrap" style={{ color: (p.closing ?? 0) < 0 ? "#f87171" : "#fff" }}>{fmtMoney(p.closing ?? 0, { whole: true })}</td>)}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {cell && data && (
        <section className="rounded-lg border p-4 space-y-2" style={card} aria-label="What's in this figure">
          <div className="flex justify-between gap-3">
            <h3 className="font-semibold text-white">{cell.group ?? (cell.dir === "in" ? "All money in" : "All money out")} · {data.periods.find(p => p.key === cell.period)?.label}</h3>
            <button type="button" onClick={() => setCell(null)} className="text-xs px-3 py-1 rounded border" style={{ ...muted, borderColor: "var(--psg-card-border)" }}>Close</button>
          </div>
          <ul className="divide-y divide-white/10">
            {shown.map((l, i) => (
              <li key={i} className="py-1.5 flex justify-between gap-3 text-sm">
                <span className="min-w-0">{l.link ? <a href={l.link} className="text-white hover:underline">{l.label}</a> : <span className="text-white">{l.label}</span>}
                  <span className="block text-xs" style={{ color: l.overdue ? "#f87171" : "var(--psg-muted)" }}>{l.overdue ? `Was due ${fmtDate(l.date)}` : fmtDate(l.date)}{!cell.group ? ` · ${l.group}` : ""}</span></span>
                <span className="text-white whitespace-nowrap">{fmtMoney(l.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data && <RegularItems data={data} entity={entity} onSaved={() => void load()} />}

      {data && (
        <p className="text-xs" style={muted}>
          Dates: invoices on their due date (else 30 days after they were issued), hires 30 days after they come back, crew pay 14 days after it&apos;s flagged, purchase orders 30 days after delivery (with VAT added), and PM fee stages on their due dates.
          {data.unassigned > 0 && ` ${data.unassigned} item${data.unassigned === 1 ? " has" : "s have"} no company set, so ${data.unassigned === 1 ? "it shows" : "they show"} only in the whole group.`}
        </p>
      )}
    </div>
  );
}

function Balances({ data, entity, onSaved }: { data: Data; entity: string; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [f, setF] = useState({ entityId: entity === "all" ? String(data.banks[0]?.id ?? "") : entity, amount: "", asOf: new Date().toISOString().slice(0, 10), notes: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true); setErr("");
    const r = await fetch("/api/finance/cash-flow/balance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, entityId: Number(f.entityId) }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) { setErr((await r?.json().catch(() => ({})))?.error ?? "That didn't save."); return; }
    setEditing(false); setF(x => ({ ...x, amount: "", notes: "" })); onSaved();
  }
  const stale = data.balances.filter(b => daysAgo(b.asOf) > 7);
  return (
    <section className="rounded-lg border p-4 space-y-3" style={card} aria-label="Bank balances">
      <div className="flex justify-between gap-3 flex-wrap items-start">
        <div className="min-w-0">
          <h3 className="font-semibold text-white">Bank {data.opening != null ? fmtMoney(data.opening) : "balance not set"}</h3>
          {data.balances.length > 0 && (
            <p className="text-xs" style={muted}>{data.balances.map(b => `${b.entity} ${fmtMoney(b.amount)} on ${fmtDate(b.asOf)}`).join(" · ")}</p>
          )}
          {data.missing.length > 0 && <p className="text-xs" style={{ color: "#fbbf24" }}>No balance yet for {data.missing.join(", ")}{data.opening != null ? ", so it's counted as nothing" : ""}.</p>}
          {stale.length > 0 && <p className="text-xs" style={{ color: "#fbbf24" }}>{stale.map(b => b.entity).join(", ")}: the balance is over a week old. Update it for a truer picture.</p>}
        </div>
        <div className="flex gap-2 flex-wrap">
          {!editing && <button type="button" onClick={() => setEditing(true)} className="text-sm px-3 py-1.5 rounded text-white" style={{ backgroundColor: "var(--psg-blue)" }}>Update a balance</button>}
          <button type="button" onClick={() => setSharing(s => !s)} aria-expanded={sharing} className="text-sm px-3 py-1.5 rounded border" style={{ ...muted, borderColor: "var(--psg-card-border)" }}>Shared bank accounts</button>
        </div>
      </div>
      {sharing && <SharedBanks data={data} onSaved={onSaved} />}
      {editing && (
        <div className="grid gap-2 sm:grid-cols-5 items-end">
          <label className="block"><span className="block text-xs mb-1" style={muted}>Bank account</span>
            <select className={inp} style={inpStyle} value={f.entityId} onChange={e => setF({ ...f, entityId: e.target.value })}>
              {data.banks.map(b => <option key={b.id} value={b.id}>{b.members.join(", ")}</option>)}
            </select></label>
          <label className="block"><span className="block text-xs mb-1" style={muted}>Balance £ (minus for overdrawn)</span>
            <input inputMode="decimal" className={inp} style={inpStyle} value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} placeholder="e.g. 42,500" /></label>
          <label className="block"><span className="block text-xs mb-1" style={muted}>On</span>
            <input type="date" className={inp} style={inpStyle} value={f.asOf} max={new Date().toISOString().slice(0, 10)} onChange={e => setF({ ...f, asOf: e.target.value })} /></label>
          <label className="block"><span className="block text-xs mb-1" style={muted}>Note</span>
            <input className={inp} style={inpStyle} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} placeholder="optional" /></label>
          <div className="flex gap-2">
            <button type="button" disabled={busy || !f.amount.trim()} onClick={() => void save()} className="text-sm px-3 py-1.5 rounded text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Saving…" : "Save"}</button>
            <button type="button" onClick={() => setEditing(false)} className="text-sm px-3 py-1.5 rounded border" style={{ ...muted, borderColor: "var(--psg-card-border)" }}>Cancel</button>
          </div>
        </div>
      )}
      {err && <p className="text-sm text-red-400" role="alert">{err}</p>}
    </section>
  );
}

/** Which companies use another company's bank account: one balance then covers them all. */
function SharedBanks({ data, onSaved }: { data: Data; onSaved: () => void }) {
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  async function set(entityId: number, bankWithId: string) {
    setBusy(entityId); setErr("");
    const r = await fetch("/api/finance/cash-flow/banks", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entityId, bankWithId: bankWithId || null }) }).catch(() => null);
    setBusy(null);
    if (!r?.ok) { setErr((await r?.json().catch(() => ({})))?.error ?? "That didn't save."); return; }
    onSaved();
  }
  const holders = data.entities.filter(e => !e.bankWithId);
  return (
    <div className="rounded border p-3 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
      <p className="text-xs" style={muted}>If a company uses another company&apos;s bank account, choose it here. You then type one balance for the account, and picking any of them shows them together.</p>
      <ul className="space-y-1.5">
        {data.entities.map(e => {
          const sharers = data.entities.filter(x => x.bankWithId === e.id);
          return (
            <li key={e.id} className="grid gap-2 sm:grid-cols-2 items-center text-sm">
              <label htmlFor={`bank-${e.id}`} className="text-white">{e.name}</label>
              {sharers.length ? (
                <span className="text-xs" style={muted}>Its own account, also used by {sharers.map(x => x.shortName || x.name).join(", ")}</span>
              ) : (
                <select id={`bank-${e.id}`} className={inp} style={inpStyle} disabled={busy === e.id} value={e.bankWithId ?? ""} onChange={ev => void set(e.id, ev.target.value)}>
                  <option value="">Its own bank account</option>
                  {holders.filter(h => h.id !== e.id).map(h => <option key={h.id} value={h.id}>Uses {h.name}&apos;s account</option>)}
                </select>
              )}
            </li>
          );
        })}
      </ul>
      {err && <p className="text-sm text-red-400" role="alert">{err}</p>}
    </div>
  );
}

function RegularItems({ data, entity, onSaved }: { data: Data; entity: string; onSaved: () => void }) {
  const blank = { entityId: entity === "all" ? String(data.entities[0]?.id ?? "") : entity, label: "", direction: "out", amount: "", every: "month", startDate: new Date().toISOString().slice(0, 10), endDate: "" };
  const [f, setF] = useState(blank);
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true); setErr("");
    const r = await fetch("/api/finance/cash-flow/items", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, entityId: Number(f.entityId) }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) { setErr((await r?.json().catch(() => ({})))?.error ?? "That didn't save."); return; }
    setAdding(false); setF(blank); onSaved();
  }
  async function remove(it: Item) {
    if (!(await confirmDialog(`Remove ${it.label} from the cash flow?`, { confirmLabel: "Remove" }))) return;
    const r = await fetch(`/api/finance/cash-flow/items/${it.id}`, { method: "DELETE" }).catch(() => null);
    if (r?.ok) onSaved(); else setErr("Couldn't remove it.");
  }
  return (
    <section className="rounded-lg border p-4 space-y-3" style={card} aria-label="Regular money in and out">
      <div className="flex justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-semibold text-white">Regular money in and out</h3>
          <p className="text-xs" style={muted}>Things the Hub can&apos;t see, like wages, rent, loan repayments or VAT.</p>
        </div>
        {!adding && <button type="button" onClick={() => setAdding(true)} className="text-sm px-3 py-1.5 rounded text-white h-fit" style={{ backgroundColor: "var(--psg-blue)" }}>Add one</button>}
      </div>
      {data.items.length > 0 && (
        <ul className="divide-y divide-white/10 text-sm">
          {data.items.map(it => (
            <li key={it.id} className="py-1.5 flex justify-between gap-3 items-center">
              <span className="min-w-0"><span className="text-white">{it.label}</span>
                <span className="block text-xs" style={muted}>{it.entity.name} · {it.direction === "in" ? "in" : "out"} · {EVERY_LABEL[it.every] ?? it.every} from {fmtDate(it.startDate)}{it.endDate ? ` to ${fmtDate(it.endDate)}` : ""}</span></span>
              <span className="flex items-center gap-3">
                <span className="whitespace-nowrap" style={{ color: it.direction === "in" ? "rgb(74,222,128)" : "#f87171" }}>{it.direction === "in" ? "+" : "−"}{fmtMoney(it.amount)}</span>
                <button type="button" onClick={() => void remove(it)} className="text-xs underline" style={muted} aria-label={`Remove ${it.label}`}>Remove</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <div className="grid gap-2 sm:grid-cols-4 items-end">
          <label className="block"><span className="block text-xs mb-1" style={muted}>Company</span>
            <select className={inp} style={inpStyle} value={f.entityId} onChange={e => setF({ ...f, entityId: e.target.value })}>
              {data.entities.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select></label>
          <label className="block"><span className="block text-xs mb-1" style={muted}>What</span>
            <input className={inp} style={inpStyle} value={f.label} onChange={e => setF({ ...f, label: e.target.value })} placeholder="e.g. Wages" /></label>
          <label className="block"><span className="block text-xs mb-1" style={muted}>In or out</span>
            <select className={inp} style={inpStyle} value={f.direction} onChange={e => setF({ ...f, direction: e.target.value })}><option value="out">Money out</option><option value="in">Money in</option></select></label>
          <label className="block"><span className="block text-xs mb-1" style={muted}>Amount £</span>
            <input inputMode="decimal" className={inp} style={inpStyle} value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} /></label>
          <label className="block"><span className="block text-xs mb-1" style={muted}>How often</span>
            <select className={inp} style={inpStyle} value={f.every} onChange={e => setF({ ...f, every: e.target.value })}>
              {Object.entries(EVERY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
          <label className="block"><span className="block text-xs mb-1" style={muted}>{f.every === "once" ? "On" : "First one on"}</span>
            <input type="date" className={inp} style={inpStyle} value={f.startDate} onChange={e => setF({ ...f, startDate: e.target.value })} /></label>
          {f.every !== "once" && (
            <label className="block"><span className="block text-xs mb-1" style={muted}>Last one (optional)</span>
              <input type="date" className={inp} style={inpStyle} value={f.endDate} onChange={e => setF({ ...f, endDate: e.target.value })} /></label>
          )}
          <div className="flex gap-2">
            <button type="button" disabled={busy || !f.label.trim() || !f.amount.trim()} onClick={() => void save()} className="text-sm px-3 py-1.5 rounded text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Saving…" : "Add"}</button>
            <button type="button" onClick={() => { setAdding(false); setF(blank); }} className="text-sm px-3 py-1.5 rounded border" style={{ ...muted, borderColor: "var(--psg-card-border)" }}>Cancel</button>
          </div>
        </div>
      )}
      {err && <p className="text-sm text-red-400" role="alert">{err}</p>}
    </section>
  );
}
