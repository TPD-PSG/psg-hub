"use client";
// Payment runs (6 Dec 2026): pick approved supplier invoices to pay together, grouped by supplier;
// mark them all paid in one go; then check each supplier's remittance email and send it.
import { useEffect, useMemo, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { bySupplier, type RunLine } from "@/lib/paymentRunCore";
import SupplierBankForm from "./SupplierBankForm";
import { londonToday } from "@/lib/today";

type RunSummary = { id: number; number: number; code?: string; entityId?: number | null; wise?: boolean; held?: boolean; status: string; approved?: boolean; standing?: boolean; cutoffAt?: string | null; payOn: string; paidAt: string | null; entity: string | null; count: number; total: number; suppliers: number; remitted: number };
type Line = RunLine & { due?: boolean; left?: number; paid?: boolean; status?: string };
type Bank = { accountName: string; sortCode: string; masked: string; receiverType: string; changedAt: string; updatedBy: string | null; recent: boolean; needsCheck?: boolean };
type Group = { key: string; supplierId: number | null; bank: Bank | null; party: string; email: string | null; total: number; lines: Line[]; remittance: { subject: string; body: string; sentAt: string | null; sentTo: string | null; copies?: RemitCopy[] } };
// Kept copies (18 Dec 2026): what went to each supplier, and each Wise file made
type RemitCopy = { id: number; number?: string | null; rebuilt?: boolean; sentTo: string; subject: string; body: string; auto: boolean; sentAt: string };
type WiseCopy = { id: number; fileName: string; payments: number; total: number; madeAt: string; madeBy: string | null };
type Run = { id: number; number: number; code?: string; status: string; payOn: string; note: string | null; entity: { id: number; name: string } | null; company: string; createdBy: string | null; paidAt: string | null; paidBy: string | null; count: number; total: number; groups: Group[];
  approvedBy: string | null; approvedAt: string | null; wiseAt: string | null; wiseBy: string | null; holds: string[]; wiseFiles?: WiseCopy[];
  remitDoneAt?: string | null; remitHeldAt?: string | null;
  standing?: boolean; cutoffAt?: string | null; waiting?: { id: number; party: string; reference: string | null; amount: number; queried: boolean }[] };
/** "Wednesday 16 December, 12:00": a weekly run's cut-off (18 Dec 2026) */
const cutoffText = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).replace(" at ", ", ");

const inp = "w-full rounded px-2.5 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const btn = "px-3 py-1.5 rounded text-sm font-medium border disabled:opacity-50";
const today = () => londonToday();
const errOf = async (r: Response) => (await r.json().catch(() => ({}))).error ?? "That didn't work";

export default function PaymentRunsTab({ onChanged }: { onChanged?: () => void }) {
  const [view, setView] = useState<{ kind: "list" } | { kind: "new" } | { kind: "run"; id: number }>({ kind: "list" });
  const [tick, setTick] = useState(0);
  const back = () => { setView({ kind: "list" }); setTick(t => t + 1); };
  if (view.kind === "new") return <NewRun onCancel={back} onMade={id => { setView({ kind: "run", id }); onChanged?.(); }} />;
  if (view.kind === "run") return <RunView id={view.id} onBack={back} onChanged={onChanged} />;
  return <RunList tick={tick} onNew={() => setView({ kind: "new" })} onOpen={id => setView({ kind: "run", id })} />;
}

function RunList({ tick, onNew, onOpen }: { tick: number; onNew: () => void; onOpen: (id: number) => void }) {
  const [runs, setRuns] = useState<RunSummary[] | null>(null);
  const [err, setErr] = useState("");
  const [tick2, setTick2] = useState(0);
  // Filters (18 Dec 2026): company, status and pay day
  const [f, setF] = useState({ entity: "", status: "", from: "", to: "" });
  const [ents, setEnts] = useState<{ id: number; name: string }[]>([]);
  const qs = new URLSearchParams(Object.entries({ entity: f.entity, from: f.from, to: f.to }).filter(([, v]) => v)).toString();
  const statusOf = (r: RunSummary) => r.status !== "draft" ? (r.remitted < r.suppliers ? "remit" : "paid") : !r.approved ? "approve" : r.wise ? "wise" : "approved";
  const shown = runs?.filter(r => !f.status || statusOf(r) === f.status || (f.status === "paid" && statusOf(r) === "remit")) ?? null;
  useEffect(() => {
    let live = true;
    fetch(`/api/finance/payment-runs${qs ? `?${qs}` : ""}`).then(async r => { const j = await r.json().catch(() => null); if (!live) return; if (!r.ok) setErr(j?.error ?? "Couldn't load the payment runs"); else { setRuns(j); if (!qs) setEnts([...new Map((j as RunSummary[]).filter(x => x.entityId && x.entity).map(x => [x.entityId!, { id: x.entityId!, name: x.entity! }])).values()].sort((a, b) => a.name.localeCompare(b.name))); } }).catch(() => { if (live) setErr("Couldn't load the payment runs"); });
    return () => { live = false; };
  }, [tick, tick2, qs]);
  const sel = `${inp} w-auto`;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm max-w-2xl" style={muted}>The Hub makes a run for PSG and TWS every Friday. Approved invoices that came in by 12:00 on a Wednesday go on the following week&apos;s Friday run by themselves. Approve it on the Wednesday of the pay week, schedule the Wise file that afternoon, mark it paid, and the remittances go to the suppliers on the pay day. You can still make a run of your own.</p>
        <button type="button" onClick={onNew} className={btn} style={{ backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "#fff" }}>+ New payment run</button>
      </div>
      <WeeklyTicks onChanged={() => setTick2(t => t + 1)} />
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      <div className="flex flex-wrap items-end gap-2" role="group" aria-label="Filter payment runs">
        <label className="text-xs space-y-1" style={muted}><span className="block">Company</span>
          <select value={f.entity} onChange={e => setF({ ...f, entity: e.target.value })} className={sel} style={inpStyle}>
            <option value="">All companies</option>
            {ents.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select></label>
        <label className="text-xs space-y-1" style={muted}><span className="block">Status</span>
          <select value={f.status} onChange={e => setF({ ...f, status: e.target.value })} className={sel} style={inpStyle}>
            <option value="">Any status</option>
            <option value="approve">Needs approving</option>
            <option value="approved">Approved · Wise file to make</option>
            <option value="wise">Wise file made · to pay</option>
            <option value="paid">Paid</option>
            <option value="remit">Paid · remittances to send</option>
          </select></label>
        <label className="text-xs space-y-1" style={muted}><span className="block">Pay day from</span>
          <input type="date" value={f.from} onChange={e => setF({ ...f, from: e.target.value })} className={sel} style={inpStyle} /></label>
        <label className="text-xs space-y-1" style={muted}><span className="block">to</span>
          <input type="date" value={f.to} onChange={e => setF({ ...f, to: e.target.value })} className={sel} style={inpStyle} /></label>
        {(f.entity || f.status || f.from || f.to) && <button type="button" onClick={() => setF({ entity: "", status: "", from: "", to: "" })} className="text-xs underline pb-2" style={muted}>Clear filters</button>}
        {shown && runs && shown.length !== runs.length && <span className="text-xs pb-2" style={muted}>{shown.length} of {runs.length} runs</span>}
      </div>
      {runs && !runs.length && <p className="text-sm rounded-lg border p-4" style={{ ...card, ...muted }}>{qs ? "No payment runs match those filters." : "No payment runs yet."}</p>}
      {runs && !!runs.length && shown && !shown.length && <p className="text-sm rounded-lg border p-4" style={{ ...card, ...muted }}>No payment runs with that status.</p>}
      {!!shown?.length && (
        <div className="rounded-lg border overflow-x-auto" style={card}>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs uppercase tracking-wider" style={muted}>
              <th className="px-4 py-2">Run</th><th className="px-4 py-2">Pay day</th><th className="px-4 py-2">Paid from</th><th className="px-4 py-2 text-right">Invoices</th><th className="px-4 py-2 text-right">Total</th><th className="px-4 py-2">Status</th>
            </tr></thead>
            <tbody>
              {shown.map(r => (
                <tr key={r.id} className="border-t cursor-pointer hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)" }} onClick={() => onOpen(r.id)}>
                  <td className="px-4 py-2 text-white"><button type="button" className="hover:underline" onClick={e => { e.stopPropagation(); onOpen(r.id); }}>{r.code ? `Run ${r.code}` : `Run ${r.number}`}</button>{r.standing && <span className="ml-2 text-xs px-1.5 py-0.5 rounded" style={{ backgroundColor: "rgba(255,255,255,0.08)", ...muted }} title={r.cutoffAt ? `Invoices in by ${cutoffText(r.cutoffAt)}` : undefined}>Weekly</span>}</td>
                  <td className="px-4 py-2 text-white">{fmtDate(r.payOn)}</td>
                  <td className="px-4 py-2" style={muted}>{r.entity ? `${r.entity}\u2019s account` : "Not set"}</td>
                  <td className="px-4 py-2 text-right text-white">{r.count} · {r.suppliers} supplier{r.suppliers === 1 ? "" : "s"}</td>
                  <td className="px-4 py-2 text-right font-medium text-white">{fmtMoney(r.total)}</td>
                  <td className="px-4 py-2">{r.status === "draft"
                    ? <span className="text-xs px-2 py-0.5 rounded-full" style={{ backgroundColor: "#5b8def22", color: "#93b4f5" }}>{r.approved ? "Draft · approved" : r.standing && !r.count ? "Nothing on it yet" : r.standing && r.cutoffAt && new Date(r.cutoffAt) > new Date() ? `Filling until ${cutoffText(r.cutoffAt)}` : r.standing && r.cutoffAt && new Date(new Date(r.cutoffAt).getTime() + 7 * 86400e3) > new Date() ? `To approve ${cutoffText(new Date(new Date(r.cutoffAt).getTime() + 7 * 86400e3).toISOString())}` : "Draft · needs approving"}</span>
                    : <span className="text-xs px-2 py-0.5 rounded-full" style={{ backgroundColor: "#10b98122", color: "#10b981" }}>Paid{r.remitted < r.suppliers ? ` · ${r.suppliers - r.remitted} remittance${r.suppliers - r.remitted === 1 ? "" : "s"} to send` : " · remittances sent"}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function NewRun({ onCancel, onMade }: { onCancel: () => void; onMade: (id: number) => void }) {
  const [payOn, setPayOn] = useState(today());
  const [entityId, setEntityId] = useState("");
  type Account = { id: number; name: string; shortName: string | null; companies: { id: number; name: string }[] };
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [data, setData] = useState<{ lines: Line[]; waiting: { count: number; total: number }; noCompany: { count: number; total: number } } | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`/api/finance/payment-runs/candidates?payOn=${payOn}${entityId ? `&entityId=${entityId}` : ""}`).then(r => (r.ok ? r.json() : null)).then(d => {
      if (!live || !d) return;
      setData(d);
      setAccounts(d.accounts ?? []);
      setPicked(new Set((d.lines as Line[]).filter(l => l.due).map(l => l.invoiceId)));
    }).catch(() => {});
    return () => { live = false; };
  }, [payOn, entityId]);
  const groups = useMemo(() => bySupplier(data?.lines ?? []), [data]);
  const total = (data?.lines ?? []).filter(l => picked.has(l.invoiceId)).reduce((s, l) => s + l.amount, 0);
  const toggle = (ids: number[], on: boolean) => setPicked(p => { const n = new Set(p); for (const i of ids) { if (on) n.add(i); else n.delete(i); } return n; });

  async function make() {
    setBusy(true);
    const r = await fetch("/api/finance/payment-runs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ payOn, entityId: entityId || null, items: [...picked].map(invoiceId => ({ invoiceId })) }) });
    setBusy(false);
    if (!r.ok) { await alertDialog(await errOf(r)); return; }
    onMade((await r.json()).id);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs" style={muted}>Pay day<input type="date" className={inp} style={inpStyle} value={payOn} onChange={e => setPayOn(e.target.value || today())} /></label>
        <label className="text-xs" style={muted}>Paid from<select className={inp} style={inpStyle} value={entityId} onChange={e => setEntityId(e.target.value)}>
          <option value="">Pick the bank account…</option>
          {accounts.map(a => <option key={a.id} value={a.id}>{a.name}&apos;s account{a.companies.length > 1 ? ` (${a.companies.map(c => c.name).join(", ")})` : ""}</option>)}
        </select></label>
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={onCancel} className={btn} style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
          <button type="button" disabled={busy || !picked.size} onClick={make} className={btn} style={{ backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "#fff" }}>Make the run · {fmtMoney(total)}</button>
        </div>
      </div>
      {!entityId && <p className="text-sm rounded-lg border p-4" style={{ ...card, ...muted }}>Pick the bank account the run is paid from. Each account gets its own run, so companies with their own account (like TWS) are never paid in the same run as the others.</p>}
      {data && data.noCompany.count > 0 && <p className="text-sm" style={{ color: "#fbbf24" }}>{data.noCompany.count} approved invoice{data.noCompany.count === 1 ? "" : "s"} ({fmtMoney(data.noCompany.total)}) {data.noCompany.count === 1 ? "has" : "have"} no company set, so can&apos;t go on any run until someone says which company {data.noCompany.count === 1 ? "it's" : "they're"} for (on Purchase invoices).</p>}
      {entityId && <p className="text-sm" style={muted}>Approved supplier invoices with something left to pay. Those due by the pay day are ticked.
        {data && data.waiting.count > 0 && <> <a href="/approve-invoices" className="underline" style={{ color: "#fbbf24" }}>{data.waiting.count} more ({fmtMoney(data.waiting.total)}) still waiting for approval</a> can&apos;t go on a run yet.</>}
      </p>}
      {entityId && data && !groups.length && <p className="text-sm rounded-lg border p-4" style={{ ...card, ...muted }}>Nothing approved to pay.</p>}
      <ul className="space-y-2">
        {groups.map(g => {
          const ids = g.lines.map(l => l.invoiceId), all = ids.every(i => picked.has(i));
          return (
            <li key={g.key} className="rounded-lg border p-3" style={card}>
              <label className="flex items-center gap-2 font-semibold text-white">
                <input type="checkbox" checked={all} onChange={e => toggle(ids, e.target.checked)} aria-label={`All of ${g.party}'s invoices`} />
                {g.party}<span className="ml-auto">{fmtMoney(g.lines.filter(l => picked.has(l.invoiceId)).reduce((s, l) => s + l.amount, 0))}</span>
              </label>
              <ul className="mt-1 space-y-0.5 pl-6">
                {(g.lines as Line[]).map(l => (
                  <li key={l.invoiceId}>
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={picked.has(l.invoiceId)} onChange={e => toggle([l.invoiceId], e.target.checked)} />
                      <span className="text-white">{l.reference ?? "No number"}</span>
                      <span style={muted}>{l.issueDate ? fmtDate(l.issueDate) : ""}{l.dueDate ? ` · due ${fmtDate(l.dueDate)}` : ""}</span>
                      <span className="ml-auto text-white">{fmtMoney(l.amount)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// Add invoices to a draft run (11 Dec 2026): the approved, unpaid ones for its bank account that
// aren't on any draft run, nothing ticked to start with
function AddToRun({ entityId, payOn, busy, onAdd }: { entityId: number; payOn: string; busy: boolean; onAdd: (ids: number[]) => void }) {
  const [lines, setLines] = useState<Line[] | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  useEffect(() => {
    let live = true;
    fetch(`/api/finance/payment-runs/candidates?payOn=${payOn}&entityId=${entityId}`).then(r => (r.ok ? r.json() : null)).then(d => { if (live) setLines(d?.lines ?? []); }).catch(() => { if (live) setLines([]); });
    return () => { live = false; };
  }, [entityId, payOn]);
  const groups = useMemo(() => bySupplier(lines ?? []), [lines]);
  const total = (lines ?? []).filter(l => picked.has(l.invoiceId)).reduce((s, l) => s + l.amount, 0);
  const toggle = (ids: number[], on: boolean) => setPicked(p => { const n = new Set(p); for (const i of ids) { if (on) n.add(i); else n.delete(i); } return n; });
  if (!lines) return <p className="text-sm" style={muted}>Loading what else could go on…</p>;
  if (!lines.length) return <p className="text-sm rounded-lg border p-4" style={{ ...card, ...muted }}>Nothing else to add: every approved, unpaid invoice for this account is already on this run or another draft one.</p>;
  return (
    <div className="rounded-lg border p-3 space-y-2" style={card}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-white">Approved invoices not on a run yet. Tick the ones to add.</p>
        <button type="button" disabled={busy || !picked.size} onClick={() => onAdd([...picked])} className={`${btn} ml-auto`} style={{ backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "#fff" }}>Add {picked.size || ""} to the run{picked.size ? ` · ${fmtMoney(total)}` : ""}</button>
      </div>
      <ul className="space-y-2">
        {groups.map(g => {
          const ids = g.lines.map(l => l.invoiceId), all = ids.every(i => picked.has(i));
          return (
            <li key={g.key}>
              <label className="flex items-center gap-2 text-sm font-semibold text-white">
                <input type="checkbox" checked={all} onChange={e => toggle(ids, e.target.checked)} aria-label={`All of ${g.party}'s invoices`} />{g.party}
              </label>
              <ul className="mt-0.5 space-y-0.5 pl-6">
                {(g.lines as Line[]).map(l => (
                  <li key={l.invoiceId}>
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={picked.has(l.invoiceId)} onChange={e => toggle([l.invoiceId], e.target.checked)} />
                      <span className="text-white">{l.reference ?? "No number"}</span>
                      <span style={muted}>{l.issueDate ? fmtDate(l.issueDate) : ""}{l.dueDate ? ` · due ${fmtDate(l.dueDate)}` : ""}{l.due ? " · due by the pay day" : ""}</span>
                      <span className="ml-auto text-white">{fmtMoney(l.amount)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function RunView({ id, onBack, onChanged }: { id: number; onBack: () => void; onChanged?: () => void }) {
  const [run, setRun] = useState<Run | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [amounts, setAmounts] = useState<Record<number, string>>({});
  const [mail, setMail] = useState<Record<string, { send: boolean; to: string; subject: string; body: string }>>({});
  const [bankFor, setBankFor] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const take = (r: Run) => {
    setRun(r);
    setAmounts(Object.fromEntries(r.groups.flatMap(g => g.lines.map(l => [l.invoiceId, String(l.amount)]))));
    setMail(Object.fromEntries(r.groups.map(g => [g.key, { send: !g.remittance.sentAt && !!g.email, to: g.remittance.sentTo ?? g.email ?? "", subject: g.remittance.subject, body: g.remittance.body }])));
  };
  useEffect(() => {
    let live = true;
    fetch(`/api/finance/payment-runs/${id}`).then(async r => { const j = await r.json().catch(() => null); if (!live) return; if (!r.ok) setErr(j?.error ?? "Couldn't load the run"); else take(j); }).catch(() => { if (live) setErr("Couldn't load the run"); });
    return () => { live = false; };
  }, [id, reload]);

  // Wise's batch file: fetched, then saved by the browser
  async function wise() {
    if (!run) return;
    if (run.wiseAt && !(await confirmDialog(`The Wise file for this run was made ${fmtDate(run.wiseAt)}${run.wiseBy ? ` by ${run.wiseBy}` : ""}. Only make it again if it was never uploaded to Wise: uploading it twice pays everyone twice.`, { confirmLabel: "Make it again" }))) return;
    setBusy(true);
    const r = await fetch(`/api/finance/payment-runs/${run.id}/wise`, { cache: "no-store" });
    setBusy(false);
    if (!r.ok) { await alertDialog(await errOf(r)); return; }
    const name = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? `Wise payment run ${run.code ?? run.number}.csv`;
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function approveRun() {
    if (!run) return;
    if (!(await confirmDialog(`Approve payment run ${run.code ?? run.number} for ${fmtMoney(run.total)}? Check who's being paid and how much first.`, { confirmLabel: "Approve" }))) return;
    const j = await call(`/api/finance/payment-runs/${run.id}/approve`, { method: "POST" });
    if (j) { take(j); onChanged?.(); }
  }
  async function call(url: string, init: RequestInit) {
    setBusy(true);
    const r = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
    setBusy(false);
    if (!r.ok) { await alertDialog(await errOf(r)); return null; }
    return r.json();
  }
  async function saveAmounts(drop?: number) {
    if (!run) return;
    const items = run.groups.flatMap(g => g.lines).filter(l => l.invoiceId !== drop).map(l => ({ invoiceId: l.invoiceId, amount: amounts[l.invoiceId] }));
    const j = await call(`/api/finance/payment-runs/${run.id}`, { method: "PATCH", body: JSON.stringify({ items }) });
    if (j) { take(j); onChanged?.(); }
    // Taken off a weekly run: it's gone onto next week's (18 Dec 2026)
    if (j?.moved?.count) await alertDialog(`Moved to next week's run, ${j.moved.code}.`);
    else if (j && drop && run.standing) await alertDialog("Taken off. It'll go on the next weekly run that's still open.");
  }
  // Draft runs (11 Dec 2026): change the pay day, and add more invoices
  async function setPayDay(v: string) {
    if (!run || !v || v === run.payOn.slice(0, 10)) return;
    const j = await call(`/api/finance/payment-runs/${run.id}`, { method: "PATCH", body: JSON.stringify({ payOn: v }) });
    if (j) { take(j); onChanged?.(); }
  }
  const [adding, setAdding] = useState(false);
  async function addInvoices(ids: number[]) {
    if (!run || !ids.length) return;
    const items = [...run.groups.flatMap(g => g.lines).map(l => ({ invoiceId: l.invoiceId, amount: amounts[l.invoiceId] })), ...ids.map(invoiceId => ({ invoiceId }))];
    const j = await call(`/api/finance/payment-runs/${run.id}`, { method: "PATCH", body: JSON.stringify({ items }) });
    if (j) { take(j); setAdding(false); onChanged?.(); }
  }
  async function del() {
    if (!run || !(await confirmDialog(`Delete draft payment run ${run.code ?? run.number}? Its invoices go back to the list to pay.`, { confirmLabel: "Delete it", danger: true }))) return;
    if (await call(`/api/finance/payment-runs/${run.id}`, { method: "DELETE" })) onBack();
  }
  async function paid() {
    if (!run || !(await confirmDialog(`Mark all ${run.count} invoice${run.count === 1 ? "" : "s"} paid (${fmtMoney(run.total)}) on ${fmtDate(run.payOn)}? Do this once the bank payments have gone.`, { confirmLabel: "Mark all paid" }))) return;
    const j = await call(`/api/finance/payment-runs/${run.id}/paid`, { method: "POST" });
    if (!j) return;
    take(j.run); onChanged?.();
    if (j.skipped?.length) await alertDialog(`Already paid, so left off: ${j.skipped.join(", ")}`);
  }
  async function testEmail() {
    if (!run) return;
    const j = await call(`/api/finance/payment-runs/${run.id}/remittances/test`, { method: "POST" });
    if (j) await alertDialog(`Test sent to ${j.sentTo}: ${j.supplier}'s remittance, with the PDF, marked TEST. It hasn't gone to ${j.supplier}.`);
  }
  async function hold(on: boolean) {
    if (!run) return;
    if (on && !(await confirmDialog("Hold this run's remittances? The Hub won't mark it paid or email the suppliers. Do this if a Wise payment failed or was cancelled.", { confirmLabel: "Hold them" }))) return;
    const j = await call(`/api/finance/payment-runs/${run.id}/hold`, { method: "POST", body: JSON.stringify({ hold: on }) });
    if (j) { take(j.run); onChanged?.(); }
  }
  async function sendRemittances() {
    if (!run) return;
    const emails = run.groups.filter(g => mail[g.key]?.send).map(g => ({ key: g.key, to: mail[g.key].to, subject: mail[g.key].subject, body: mail[g.key].body }));
    if (!emails.length) { await alertDialog("Tick the remittances to send"); return; }
    const again = run.groups.some(g => mail[g.key]?.send && g.remittance.sentAt);
    if (!(await confirmDialog(`Send ${emails.length} remittance email${emails.length === 1 ? "" : "s"}?`, { confirmLabel: "Send" }))) return;
    const j = await call(`/api/finance/payment-runs/${run.id}/remittances`, { method: "POST", body: JSON.stringify({ emails, again }) });
    if (!j) return;
    take(j.run);
    if (j.failed?.length) await alertDialog(`These didn't send: ${j.failed.map((f: { party: string; error: string }) => `${f.party} (${f.error})`).join("; ")}`);
  }

  if (err) return <div className="space-y-2"><button type="button" onClick={onBack} className="text-sm text-blue-400">← Payment runs</button><p role="alert" className="text-sm text-red-400">{err}</p></div>;
  if (!run) return <p className="text-sm" style={muted}>Loading…</p>;
  const draft = run.status === "draft";
  const toSend = run.groups.filter(g => !g.remittance.sentAt).length;
  const missingBank = run.groups.filter(g => !g.bank).length;
  const recentBank = run.groups.filter(g => g.bank?.recent && !g.bank?.needsCheck).map(g => g.party);
  const uncheckedBank = run.groups.filter(g => g.bank?.needsCheck).map(g => g.party);
  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="text-sm text-blue-400 hover:text-blue-300">← Payment runs</button>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Payment run {run.code ?? run.number} · {fmtMoney(run.total)}</h2>
          <p className="text-sm" style={muted}>
            {draft
              ? <label className="inline-flex items-center gap-1">Pay day <input type="date" aria-label="Pay day" defaultValue={run.payOn.slice(0, 10)} key={run.payOn} disabled={busy} onBlur={e => void setPayDay(e.target.value)} onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} className="rounded px-1.5 py-0.5 text-sm text-white border" style={inpStyle} /></label>
              : <>Pay day {fmtDate(run.payOn)}</>}{run.standing ? " · weekly run" : ""} · {run.count} invoice{run.count === 1 ? "" : "s"} · {run.groups.length} supplier{run.groups.length === 1 ? "" : "s"}{run.entity ? ` · ${run.entity.name}` : ""}
            {draft ? `${run.createdBy ? ` · made by ${run.createdBy}` : ""}${run.approvedAt ? ` · approved${run.approvedBy ? ` by ${run.approvedBy}` : ""}` : " · needs approving"}${run.wiseAt ? ` · Wise file made ${fmtDate(run.wiseAt)}` : ""}` : ` · paid${run.paidBy ? ` by ${run.paidBy}` : ""}${run.paidAt ? ` on ${fmtDate(run.paidAt)}` : ""}`}
          </p>
          {/* Automatic remittances (18 Dec 2026): 9am on the pay day, once the Wise file is made */}
          {!run.remitDoneAt && (run.wiseAt || !draft) && new Date(run.payOn) >= new Date("2026-12-18") && (
            <p className="text-sm mt-1 flex flex-wrap items-center gap-2" style={{ color: run.remitHeldAt ? "#f59e0b" : "var(--psg-muted)" }}>
              {run.remitHeldAt
                ? "Remittances held: the Hub won't mark this run paid or email the suppliers."
                : `On ${fmtDate(run.payOn)} at 9am the Hub ${draft ? "marks this run paid and " : ""}emails each supplier their remittance with the PDF.`}
              <button type="button" disabled={busy} onClick={() => hold(!run.remitHeldAt)} className="text-xs underline" style={{ color: "#fff" }}>{run.remitHeldAt ? "Let them go" : "Hold remittances"}</button>
            </p>
          )}
          {run.groups.length > 0 && <button type="button" disabled={busy} onClick={testEmail} className="text-xs underline mt-1" style={{ color: "var(--psg-muted)" }}>Email me a test remittance</button>}
        </div>
        {draft && (
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => setAdding(v => !v)} aria-expanded={adding} className={btn} style={{ borderColor: "var(--psg-card-border)", color: "#fff" }}>{adding ? "Close" : "Add invoices"}</button>
            {!run.approvedAt && <button type="button" disabled={busy || !run.count} title={!run.count ? "Nothing on it to pay yet" : undefined} onClick={approveRun} className={btn} style={{ borderColor: "#16a34a", color: "#4ade80" }}>Approve run</button>}
            <button type="button" disabled={busy || missingBank > 0 || !run.approvedAt || run.holds.length > 0} onClick={wise} title={!run.approvedAt ? "Approve the run first" : missingBank ? "Add every supplier's bank details first" : run.holds.length ? "Check the new bank details first" : undefined} className={btn} style={{ borderColor: "var(--psg-blue)", color: "#fff" }}>Download Wise file</button>
            {!run.standing && <button type="button" disabled={busy} onClick={del} className={btn} style={{ borderColor: "#f87171", color: "#f87171" }}>Delete draft</button>}
            <button type="button" disabled={busy || !run.approvedAt} onClick={paid} title={!run.approvedAt ? "Approve the run first" : undefined} className={btn} style={{ backgroundColor: "#16a34a", borderColor: "#16a34a", color: "#fff" }}>Mark all paid</button>
          </div>
        )}
      </div>

      {!!run.wiseFiles?.length && (
        <div className="text-xs space-y-1" style={muted} aria-label="Wise files made">
          <span className="text-white font-semibold">Wise files made</span> (a copy of each, as it was downloaded; it has full bank details, so each download is logged)
          <ul className="space-y-0.5">
            {run.wiseFiles.map(w => (
              <li key={w.id}>
                <a href={`/api/finance/payment-runs/${run.id}/copies/${w.id}?kind=wise`} className="underline text-white">{w.fileName}</a>
                {" "}· {w.payments} payment{w.payments === 1 ? "" : "s"}, {fmtMoney(w.total)} · {new Date(w.madeAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}{w.madeBy ? ` by ${w.madeBy}` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
      {draft && adding && run.entity && <AddToRun entityId={run.entity.id} payOn={run.payOn.slice(0, 10)} busy={busy} onAdd={ids => void addInvoices(ids)} />}
      {draft && missingBank > 0 && <p className="text-sm" style={{ color: "#fbbf24" }}>{missingBank} supplier{missingBank === 1 ? " needs" : "s need"} bank details before the Wise file can be made.</p>}
      {recentBank.length > 0 && <p className="text-sm" style={{ color: "#fbbf24" }}>Bank details changed in the last 14 days for {recentBank.join(", ")}. Ring them on a number you already had to check before paying.</p>}
      {draft && run.standing && run.cutoffAt && (
        <p className="text-sm" style={muted}>
          {run.approvedAt
            ? "Approved, so nothing more is added: invoices approved from now on go on next week's run."
            : new Date(run.cutoffAt) > new Date()
              ? `The Hub adds approved invoices that come in by ${cutoffText(run.cutoffAt)}, until the run is approved. Approval is asked for on ${cutoffText(new Date(new Date(run.cutoffAt).getTime() + 7 * 86400e3).toISOString())}. Anything you take off stays off until this run is approved, then moves to next week\u2019s.`
              : `Invoices that came in by ${cutoffText(run.cutoffAt)} are on it once approved by their budget owner, until the run is approved. Later ones go on next week's run. Approval is asked for on ${cutoffText(new Date(new Date(run.cutoffAt).getTime() + 7 * 86400e3).toISOString())}, so the Wise file can be scheduled that afternoon.`}
          {" "}If it isn&apos;t paid, it clears itself after the pay day and what&apos;s on it moves to the next run.
        </p>
      )}
      {draft && !run.approvedAt && !!run.waiting?.length && (
        <div className="rounded-lg border p-3 text-sm" style={{ ...card, borderColor: "#fbbf2455" }}>
          <p style={{ color: "#fbbf24" }}>{run.waiting.length} invoice{run.waiting.length === 1 ? "" : "s"} came in by the cut-off but {run.waiting.length === 1 ? "is" : "are"} still waiting for the budget owner ({fmtMoney(run.waiting.reduce((s, w) => s + w.amount, 0))}). {run.waiting.length === 1 ? "It joins" : "They join"} this run once approved, if that&apos;s before the run is approved.</p>
          <ul className="mt-1.5 space-y-0.5" style={muted}>{run.waiting.slice(0, 12).map(w => <li key={w.id}>{w.party}{w.reference ? ` · ${w.reference}` : ""} · {fmtMoney(w.amount)}{w.queried ? " · queried" : ""}</li>)}{run.waiting.length > 12 && <li>and {run.waiting.length - 12} more</li>}</ul>
        </div>
      )}
      {draft && !run.approvedAt && !!run.count && <p className="text-sm" style={{ color: "#fbbf24" }}>This run needs approving before the Wise file can be made: by {run.createdBy ? `someone other than ${run.createdBy}` : "someone"} whose approval limit covers {fmtMoney(run.total)}, or by someone who can pay alone.</p>}
      {uncheckedBank.length > 0 && <p className="text-sm" style={{ color: "#fbbf24" }}>New or changed bank details for {uncheckedBank.join(", ")} haven&apos;t been checked yet, so the Wise file waits. Ring them on a number you already had, then press Change › Mark as checked by phone (someone other than whoever typed them in).</p>}
      {draft && !missingBank && <p className="text-sm" style={muted}>Download the Wise file and upload it in Wise Business › Batch payments. Once Wise has sent the payments, come back and press Mark all paid.</p>}

      <ul className="space-y-2">
        {run.groups.map(g => (
          <li key={g.key} className="rounded-lg border p-3 space-y-2" style={card}>
            <div className="flex items-center gap-2 font-semibold text-white">{g.party}<span className="ml-auto">{fmtMoney(g.total)}</span></div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {g.bank
                ? <span style={muted}>Pays to {g.bank.accountName} · {g.bank.sortCode} {g.bank.masked}{g.bank.receiverType === "PERSON" ? " · a person" : ""}</span>
                : <span style={{ color: "#fbbf24" }}>{g.supplierId ? "No bank details yet" : "Typed name only: link it to a supplier (Purchase › Link them) to add bank details"}</span>}
              {g.bank?.needsCheck && <span style={{ color: "#fbbf24" }}>· new or changed bank details, not checked by phone yet: the Wise file waits for this</span>}
              {g.bank?.recent && !g.bank?.needsCheck && <span style={{ color: "#fbbf24" }}>· changed {fmtDate(g.bank.changedAt)}{g.bank.updatedBy ? ` by ${g.bank.updatedBy}` : ""}: check by phone before paying</span>}
              {g.supplierId && bankFor !== g.key && <button type="button" onClick={() => setBankFor(g.key)} className="text-blue-400 hover:text-blue-300">{g.bank ? "Change" : "Add bank details"}</button>}
            </div>
            {g.supplierId && bankFor === g.key && <SupplierBankForm supplierId={g.supplierId} party={g.party} onClose={() => setBankFor(null)} onSaved={() => { setBankFor(null); setReload(x => x + 1); }} />}
            <ul className="space-y-1">
              {g.lines.map(l => (
                <li key={l.invoiceId} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-white">{l.reference ?? "No number"}</span>
                  <span style={muted}>{l.issueDate ? fmtDate(l.issueDate) : ""}{l.dueDate ? ` · due ${fmtDate(l.dueDate)}` : ""}</span>
                  {draft ? (
                    <span className="ml-auto flex items-center gap-2">
                      <label className="sr-only" htmlFor={`amt-${l.invoiceId}`}>Amount to pay on {l.reference ?? "this invoice"}</label>
                      <input id={`amt-${l.invoiceId}`} type="number" step="0.01" min="0" className="w-28 rounded px-2 py-1 text-sm text-white border text-right" style={inpStyle}
                        value={amounts[l.invoiceId] ?? ""} onChange={e => setAmounts(a => ({ ...a, [l.invoiceId]: e.target.value }))} onBlur={() => { if (Number(amounts[l.invoiceId]) !== l.amount) void saveAmounts(); }} />
                      {l.left !== undefined && l.left !== l.amount && <span className="text-xs" style={muted}>of {fmtMoney(l.left)}</span>}
                      <button type="button" disabled={busy || (run.count === 1 && !run.standing)} onClick={() => saveAmounts(l.invoiceId)} className="text-xs text-red-400 disabled:opacity-40">Take off</button>
                    </span>
                  ) : (
                    <span className="ml-auto text-white">{fmtMoney(l.amount)} {l.paid ? <span className="text-xs" style={{ color: "#10b981" }}>paid</span> : <span className="text-xs" style={muted}>left off</span>}</span>
                  )}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>

      {!draft && (
        <section className="space-y-3" aria-label="Remittances">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold text-white">Remittances</h3>
              <p className="text-sm" style={muted}>One email to each supplier saying what&apos;s been paid, with a PDF remittance advice attached. They go by themselves at 9am on the pay day; send any here by hand. {toSend ? `${toSend} still to send.` : "All sent."}</p>
            </div>
            <button type="button" disabled={busy} onClick={sendRemittances} className={btn} style={{ backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "#fff" }}>Send ticked remittances</button>
          </div>
          {run.groups.map(g => {
            const m = mail[g.key];
            if (!m) return null;
            const set = (x: Partial<typeof m>) => setMail(s => ({ ...s, [g.key]: { ...m, ...x } }));
            return (
              <div key={g.key} className="rounded-lg border p-3 space-y-2" style={card}>
                <label className="flex items-center gap-2 text-sm text-white font-semibold">
                  <input type="checkbox" checked={m.send} onChange={e => set({ send: e.target.checked })} />
                  {g.party} · {fmtMoney(g.total)}
                  <span className="ml-auto text-xs font-normal" style={{ color: g.remittance.sentAt ? "#10b981" : "var(--psg-muted)" }}>
                    {g.remittance.sentAt ? `Sent ${fmtDate(g.remittance.sentAt)} to ${g.remittance.sentTo}` : g.email ? "Not sent yet" : "No email address on file"}
                  </span>
                </label>
                {!!g.remittance.copies?.length && (
                  <ul className="text-xs space-y-1 pl-6" aria-label={`Copies of what went to ${g.party}`}>
                    {g.remittance.copies.map(c => (
                      <li key={c.id} style={muted}>
                        <a href={`/api/finance/payment-runs/${run.id}/copies/${c.id}?kind=remittance`} target="_blank" rel="noreferrer" className="underline text-white">View sent remittance{c.number ? ` ${c.number}` : ""}</a>
                        {" "}· {new Date(c.sentAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })} to {c.sentTo}{c.auto ? " · sent by the Hub" : ""}{c.rebuilt ? " · rebuilt afterwards from the run (it went before copies were kept)" : ""}
                        <details className="inline-block ml-2"><summary className="cursor-pointer inline">the email</summary><div className="mt-1 whitespace-pre-wrap rounded border p-2" style={card}><strong className="text-white">{c.subject}</strong>{"\n\n"}{c.body}</div></details>
                      </li>
                    ))}
                  </ul>
                )}
                {m.send && (
                  <div className="space-y-2">
                    <label className="block text-xs" style={muted}>To<input className={inp} style={inpStyle} value={m.to} onChange={e => set({ to: e.target.value })} placeholder="accounts@supplier.co.uk" /></label>
                    <label className="block text-xs" style={muted}>Subject<input className={inp} style={inpStyle} value={m.subject} onChange={e => set({ subject: e.target.value })} /></label>
                    <label className="block text-xs" style={muted}>Message<textarea rows={9} className={inp} style={inpStyle} value={m.body} onChange={e => set({ body: e.target.value })} /></label>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}

/** Which bank accounts get a run every Friday (18 Dec 2026): ticks, changed by Finance editors. */
function WeeklyTicks({ onChanged }: { onChanged: () => void }) {
  const [accounts, setAccounts] = useState<{ id: number; name: string; companies: string[]; weekly: boolean }[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    fetch("/api/finance/payment-runs/weekly").then(r => (r.ok ? r.json() : null)).then(d => { if (live && Array.isArray(d)) setAccounts(d); }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!accounts?.length) return null;
  async function toggle(id: number) {
    if (!accounts) return;
    const next = accounts.map(a => (a.id === id ? { ...a, weekly: !a.weekly } : a));
    setErr("");
    const r = await fetch("/api/finance/payment-runs/weekly", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: next.filter(a => a.weekly).map(a => a.id) }) });
    if (!r.ok) { setErr(await errOf(r)); return; }
    setAccounts(next); onChanged();
  }
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" style={muted}>
      <span>Weekly runs for:</span>
      {accounts.map(a => (
        <label key={a.id} className="inline-flex items-center gap-1.5 cursor-pointer" title={a.companies.join(", ")}>
          <input type="checkbox" checked={a.weekly} onChange={() => void toggle(a.id)} /> <span className="text-white">{a.name}</span>
        </label>
      ))}
      {err && <span role="alert" className="text-red-400">{err}</span>}
    </div>
  );
}
