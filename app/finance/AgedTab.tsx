"use client";
// Aged debtors and creditors (6 Dec 2026): one line per client or supplier with what's in each age
// band, open a line for its invoices, download as a spreadsheet. Debtors also get statements: one at
// a time (download or email after checking), or ticked several and sent one after another.
import { Fragment, useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import { BUCKETS, type BucketKey } from "@/lib/moneyOwed";
import { saveFile } from "./InvoiceBulkBar";
import type { StatementPdfData } from "@/lib/statementPdf";

type Side = "debtors" | "creditors";
type Party = { key: string; party: string; partyId: number | null; accountRef: string | null; email: string | null; bands: Record<BucketKey, number>; total: number; oldestDays: number; count: number };
type Item = { partyKey: string; id: number; reference: string | null; description: string; issueDate: string | null; due: string | null; daysOver: number; left: number };
type Data = {
  parties: Party[]; items: Item[]; totals: Record<BucketKey | "all", number>;
  entities: { id: number; name: string; shortName: string | null }[];
  lastStatement: Record<number, { at: string; mode: string; by: string | null }>;
};
type Mode = "open" | "activity";
type Statement = StatementPdfData & { email: { to: string; subject: string; body: string; from: string | null }; lastSent: { at: string; to: string; mode: string; by: string | null } | null };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const inp = "w-full rounded px-2 py-1 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const BAND_COLOUR: Record<BucketKey, string> = { not_due: "var(--psg-muted)", d1_30: "#fbbf24", d31_60: "#fb923c", d61_90: "#f87171", d90: "#ef4444" };
const errOf = async (r: Response) => (await r.json().catch(() => ({}))).error ?? "That didn't work";
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const threeMonthsBack = () => { const t = new Date(); return ymd(new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - 2, 1))); };
const query = (mode: Mode, start: string, end: string) => (mode === "open" ? "mode=open" : `mode=activity&start=${start}&end=${end}`);

export default function AgedTab({ side }: { side: Side }) {
  const [entity, setEntity] = useState("all");
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [one, setOne] = useState<{ id: number; name: string } | null>(null);
  const [bulk, setBulk] = useState(false);
  const [tick, setTick] = useState(0);
  const debtors = side === "debtors";
  const ent = entity === "all" ? "" : `&entity=${entity}`;

  useEffect(() => {
    let live = true;
    fetch(`/api/finance/aged?side=${side}${ent}`, { cache: "no-store" })
      .then(async r => { const j = await r.json().catch(() => null); if (!live) return; if (!r.ok) setErr(j?.error ?? "Couldn't load"); else { setErr(""); setData(j); } })
      .catch(() => { if (live) setErr("Couldn't load"); });
    return () => { live = false; };
  }, [side, ent, tick]);

  const parties = data?.parties ?? [];
  const canTick = (p: Party) => debtors && p.partyId != null && p.key.startsWith("c:");
  const shown = parties.filter(canTick);
  const allTicked = shown.length > 0 && shown.every(p => ticked.has(p.partyId!));
  const toggle = (id: number) => setTicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const overdue = data ? data.totals.all - data.totals.not_due : 0;
  const pickedNames = parties.filter(p => p.partyId != null && ticked.has(p.partyId) && canTick(p)).map(p => ({ id: p.partyId!, name: p.party }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Company">
          {[{ id: "all", name: "Whole group" }, ...(data?.entities ?? []).map(e => ({ id: String(e.id), name: e.shortName || e.name })), { id: "none", name: "No company set" }].map(e => (
            <button key={e.id} type="button" onClick={() => { setEntity(e.id); setOpen(null); setTicked(new Set()); }} aria-pressed={entity === e.id} className="px-3 py-1 rounded text-xs"
              style={{ backgroundColor: entity === e.id ? "rgba(91,141,239,0.2)" : "transparent", color: entity === e.id ? "#fff" : "var(--psg-muted)" }}>{e.name}</button>
          ))}
        </div>
        <span className="ml-auto flex gap-3 text-xs">
          <button type="button" onClick={() => saveFile(`/api/finance/aged/export?side=${side}${ent}`, `Aged ${side}.csv`)} className="text-blue-400 hover:text-blue-300">Download</button>
          <button type="button" onClick={() => saveFile(`/api/finance/aged/export?side=${side}&detail=1${ent}`, `Aged ${side} by invoice.csv`)} className="text-blue-400 hover:text-blue-300">Download by invoice</button>
        </span>
      </div>
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      {!data && !err && <p className="text-sm" style={muted}>Loading…</p>}

      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <div className="rounded-lg border p-3" style={card}>
            <span className="block text-xs" style={muted}>{debtors ? "Owed to us" : "We owe"}</span>
            <span className="block text-lg font-semibold text-white">{fmtMoney(data.totals.all)}</span>
            <span className="block text-xs" style={{ color: overdue > 0 ? "#f87171" : "var(--psg-muted)" }}>{fmtMoney(overdue)} overdue</span>
          </div>
          {BUCKETS.map(b => (
            <div key={b.key} className="rounded-lg border p-3" style={card}>
              <span className="block text-xs" style={{ color: BAND_COLOUR[b.key] }}>{b.label}</span>
              <span className="block text-lg font-semibold text-white">{fmtMoney(data.totals[b.key])}</span>
            </div>
          ))}
        </div>
      )}

      {debtors && pickedNames.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 text-sm" style={{ ...card, borderColor: "var(--psg-blue)" }}>
          <span className="text-white">{pickedNames.length} client{pickedNames.length === 1 ? "" : "s"} ticked</span>
          <button type="button" onClick={() => setBulk(true)} className="px-3 py-1 rounded text-sm font-medium text-white" style={{ backgroundColor: "var(--psg-blue)" }}>Send statements</button>
          <button type="button" onClick={() => setTicked(new Set())} className="text-xs" style={muted}>Clear</button>
        </div>
      )}

      {data && !parties.length && (
        <p className="text-sm rounded-lg border p-4" style={{ ...card, ...muted }}>
          {debtors ? "Nobody owes us anything here. Sent sales invoices and invoiced PM fees show until they're paid." : "We don't owe anyone here. Supplier invoices show until they're paid."}
        </p>
      )}

      {parties.length > 0 && (
        <div className="rounded-lg border overflow-x-auto" style={card}>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs" style={muted}>
              {debtors && <th className="px-2 py-2 w-8"><input type="checkbox" aria-label="Tick every client" checked={allTicked} onChange={() => setTicked(allTicked ? new Set() : new Set(shown.map(p => p.partyId!)))} /></th>}
              <th className="px-3 py-2 font-medium min-w-[190px]">{debtors ? "Client" : "Supplier"}</th>
              {BUCKETS.map(b => <th key={b.key} className="px-3 py-2 font-medium text-right whitespace-nowrap">{b.label}</th>)}
              <th className="px-3 py-2 font-medium text-right">Total</th>
              {debtors && <th className="px-3 py-2" />}
            </tr></thead>
            <tbody>
              {parties.map(p => {
                const last = p.partyId != null ? data!.lastStatement[p.partyId] : undefined;
                const isOpen = open === p.key;
                return (
                  <Fragment key={p.key}>
                    <tr className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                      {debtors && <td className="px-2 py-2">{canTick(p) && <input type="checkbox" aria-label={`Tick ${p.party}`} checked={ticked.has(p.partyId!)} onChange={() => toggle(p.partyId!)} />}</td>}
                      <td className="px-3 py-2 min-w-[190px]">
                        <button type="button" onClick={() => setOpen(isOpen ? null : p.key)} aria-expanded={isOpen} className="text-left text-white hover:underline">{p.party}</button>
                        <span className="block text-xs" style={muted}>
                          {p.accountRef ? `${p.accountRef} · ` : ""}{p.count} invoice{p.count === 1 ? "" : "s"}
                          {!p.partyId && ` · not linked to a ${debtors ? "client" : "supplier"}`}
                          {last && ` · statement sent ${fmtDate(last.at)}`}
                        </span>
                      </td>
                      {BUCKETS.map(b => <td key={b.key} className="px-3 py-2 text-right whitespace-nowrap" style={{ color: p.bands[b.key] ? (b.key === "not_due" ? "#fff" : BAND_COLOUR[b.key]) : "var(--psg-muted)" }}>{p.bands[b.key] ? fmtMoney(p.bands[b.key]) : "–"}</td>)}
                      <td className="px-3 py-2 text-right font-medium text-white whitespace-nowrap">{fmtMoney(p.total)}</td>
                      {debtors && <td className="px-3 py-2 text-right">{canTick(p) && <button type="button" onClick={() => setOne({ id: p.partyId!, name: p.party })} className="text-xs text-blue-400 hover:text-blue-300 whitespace-nowrap">Statement</button>}</td>}
                    </tr>
                    {isOpen && (
                      <tr><td colSpan={debtors ? 9 : 7} className="px-3 pb-3">
                        <ul className="space-y-1 text-xs">
                          {data!.items.filter(i => i.partyKey === p.key).sort((a, b) => b.daysOver - a.daysOver).map(i => (
                            <li key={i.id} className="flex flex-wrap gap-x-3">
                              <span className="text-white">{i.reference ?? "No number"}</span>
                              <span style={muted}>{i.description}</span>
                              <span style={muted}>dated {fmtDate(i.issueDate)} · due {fmtDate(i.due)}</span>
                              <span style={{ color: i.daysOver > 0 ? "#f87171" : "var(--psg-muted)" }}>{i.daysOver > 0 ? `${i.daysOver} days over` : "not due yet"}</span>
                              <span className="ml-auto text-white">{fmtMoney(i.left)}</span>
                            </li>
                          ))}
                        </ul>
                      </td></tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!debtors && <p className="text-xs" style={muted}>Due dates use each supplier&apos;s payment terms (30 days if none are set) when their invoice doesn&apos;t give one.</p>}

      {one && <StatementDialog clientId={one.id} name={one.name} onClose={() => setOne(null)} onSent={() => setTick(t => t + 1)} />}
      {bulk && <BulkStatements clients={pickedNames} onClose={() => setBulk(false)} onDone={() => { setTicked(new Set()); setTick(t => t + 1); }} />}
    </div>
  );
}

function ModeFields({ mode, setMode, start, setStart, end, setEnd, disabled }: { mode: Mode; setMode: (m: Mode) => void; start: string; setStart: (s: string) => void; end: string; setEnd: (s: string) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex gap-1" role="group" aria-label="Kind of statement">
        {([["open", "What's owed"], ["activity", "Everything in a period"]] as [Mode, string][]).map(([k, l]) => (
          <button key={k} type="button" disabled={disabled} onClick={() => setMode(k)} aria-pressed={mode === k} className="px-3 py-1 rounded text-xs border"
            style={{ borderColor: mode === k ? "var(--psg-blue)" : "var(--psg-card-border)", color: mode === k ? "#fff" : "var(--psg-muted)", backgroundColor: mode === k ? "rgba(91,141,239,0.2)" : "transparent" }}>{l}</button>
        ))}
      </div>
      {mode === "activity" && (
        <>
          <label className="text-xs" style={muted}>From<input type="date" disabled={disabled} value={start} onChange={e => setStart(e.target.value)} className={inp} style={inpStyle} /></label>
          <label className="text-xs" style={muted}>To<input type="date" disabled={disabled} value={end} onChange={e => setEnd(e.target.value)} className={inp} style={inpStyle} /></label>
        </>
      )}
    </div>
  );
}

export function StatementDialog({ clientId, name, onClose, onSent }: { clientId: number; name: string; onClose: () => void; onSent: () => void }) {
  const [mode, setMode] = useState<Mode>("open");
  const [start, setStart] = useState(threeMonthsBack);
  const [end, setEnd] = useState(() => ymd(new Date()));
  const [s, setS] = useState<Statement | null>(null);
  const [err, setErr] = useState("");
  const [to, setTo] = useState(""), [subject, setSubject] = useState(""), [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState("");

  useEffect(() => {
    let live = true;
    fetch(`/api/finance/statements/${clientId}?${query(mode, start, end)}`, { cache: "no-store" }).then(async r => {
      const j = await r.json().catch(() => null);
      if (!live) return;
      if (!r.ok) { setErr(j?.error ?? "Couldn't load"); setS(null); return; }
      setErr(""); setS(j);
      setTo(t => t || j.email.to); setSubject(j.email.subject); setBody(j.email.body);
    }).catch(() => { if (live) setErr("Couldn't load"); });
    return () => { live = false; };
  }, [clientId, mode, start, end]);

  async function download() {
    if (!s) return;
    const lib = await import("@/lib/statementPdf");
    (await lib.makeStatementPDF(s)).save(lib.statementFileName(s));
  }
  async function send() {
    if (!s) return;
    setBusy(true); setErr("");
    try {
      const pdf = await (await import("@/lib/statementPdf")).statementPdfBase64(s);
      const r = await fetch(`/api/finance/statements/${clientId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode, start, end, to, subject, body, pdf }) });
      if (!r.ok) throw new Error(await errOf(r));
      const d = await r.json();
      setSent(`Sent to ${d.sentTo.join(", ")}${d.sentFrom !== "the Hub" ? ` from ${d.sentFrom}` : ""}.`);
      onSent();
    } catch (e) { setErr(e instanceof Error ? e.message : "It didn't send"); }
    setBusy(false);
  }

  const total = s ? (mode === "activity" && s.activity ? s.activity.closing : s.open.total) : 0;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={`Statement for ${name}`}>
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg border p-4 space-y-3" style={card}>
        <h2 className="text-lg font-semibold text-white">Statement for {name}</h2>
        <ModeFields mode={mode} setMode={setMode} start={start} setStart={setStart} end={end} setEnd={setEnd} disabled={busy || !!sent} />
        {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
        {!s && !err && <p className="text-sm" style={muted}>Loading…</p>}
        {s && (
          <>
            <p className="text-sm text-white">
              {mode === "activity" && s.activity
                ? <>Brought forward {fmtMoney(s.activity.opening)}, {s.activity.lines.length} item{s.activity.lines.length === 1 ? "" : "s"}, balance {fmtMoney(total)}.</>
                : <>{s.open.lines.length} invoice{s.open.lines.length === 1 ? "" : "s"} unpaid, {fmtMoney(total)} owed.</>}
              {s.open.overdue > 0 && <span style={{ color: "#f87171" }}> {fmtMoney(s.open.overdue)} overdue.</span>}
              {!s.bank && <span style={{ color: "#fbbf24" }}> No bank details are set, so none will show: add them under Finance › Sales › Invoice settings.</span>}
            </p>
            {s.lastSent && <p className="text-xs" style={muted}>Last statement sent {fmtDate(s.lastSent.at)} to {s.lastSent.to}{s.lastSent.by ? ` by ${s.lastSent.by}` : ""}.</p>}
            <button type="button" onClick={download} className="text-sm text-blue-400 hover:text-blue-300">Download the PDF</button>
            <div className="space-y-2 rounded border p-3" style={{ borderColor: "var(--psg-card-border)" }}>
              <p className="text-xs" style={muted}>Check the email{s.email.from ? `: it goes from ${s.email.from}` : ""}. Nothing is sent until you press Send.</p>
              <label className="block text-xs" style={muted}>To<input className={inp} style={inpStyle} value={to} disabled={busy || !!sent} onChange={e => setTo(e.target.value)} placeholder="accounts@client.co.uk" /></label>
              <label className="block text-xs" style={muted}>Subject<input className={inp} style={inpStyle} value={subject} disabled={busy || !!sent} onChange={e => setSubject(e.target.value)} /></label>
              <label className="block text-xs" style={muted}>Message<textarea rows={8} className={inp} style={inpStyle} value={body} disabled={busy || !!sent} onChange={e => setBody(e.target.value)} /></label>
            </div>
          </>
        )}
        {sent && <p className="text-sm" style={{ color: "#10b981" }}>{sent}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="px-3 py-1.5 rounded text-sm border disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>{sent ? "Close" : "Cancel"}</button>
          {!sent && <button type="button" onClick={send} disabled={busy || !s || !to.trim()} className="px-3 py-1.5 rounded text-sm font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Sending…" : "Send"}</button>}
        </div>
      </div>
    </div>
  );
}

type BulkRow = { id: number; name: string; to: string; state: "ready" | "sending" | "sent" | "failed"; error?: string };

function BulkStatements({ clients, onClose, onDone }: { clients: { id: number; name: string }[]; onClose: () => void; onDone: () => void }) {
  const [mode, setMode] = useState<Mode>("open");
  const [start, setStart] = useState(threeMonthsBack);
  const [end, setEnd] = useState(() => ymd(new Date()));
  const [rows, setRows] = useState<BulkRow[] | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all(clients.map(async c => {
      const d = await fetch(`/api/finance/statements/${c.id}?mode=open`).then(r => (r.ok ? r.json() : null)).catch(() => null);
      return { id: c.id, name: c.name, to: d?.email?.to ?? "", state: "ready" as const };
    })).then(r => { if (live) setRows(r); });
    return () => { live = false; };
  }, [clients]);

  const set = (id: number, x: Partial<BulkRow>) => setRows(rs => rs?.map(r => (r.id === id ? { ...r, ...x } : r)) ?? null);
  async function sendAll() {
    if (!rows) return;
    setRunning(true);
    const lib = await import("@/lib/statementPdf");
    for (const row of rows) {
      if (row.state === "sent" || !row.to.trim()) continue;
      set(row.id, { state: "sending", error: undefined });
      try {
        const g = await fetch(`/api/finance/statements/${row.id}?${query(mode, start, end)}`);
        if (!g.ok) throw new Error(await errOf(g));
        const s = await g.json() as Statement;
        const pdf = await lib.statementPdfBase64(s);
        const r = await fetch(`/api/finance/statements/${row.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode, start, end, to: row.to, subject: s.email.subject, body: s.email.body, pdf }) });
        if (!r.ok) throw new Error(await errOf(r));
        set(row.id, { state: "sent" });
      } catch (e) { set(row.id, { state: "failed", error: e instanceof Error ? e.message : "It didn't send" }); }
    }
    setRunning(false);
    onDone();
  }

  const ready = rows?.filter(r => r.state !== "sent" && r.to.trim()).length ?? 0;
  const noEmail = rows?.filter(r => !r.to.trim()).length ?? 0;
  const finished = !!rows && !running && rows.some(r => r.state === "sent" || r.state === "failed");
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Send statements">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg border p-4 space-y-3" style={card}>
        <h2 className="text-lg font-semibold text-white">Send {clients.length} statement{clients.length === 1 ? "" : "s"}</h2>
        <ModeFields mode={mode} setMode={setMode} start={start} setStart={setStart} end={end} setEnd={setEnd} disabled={running || finished} />
        <p className="text-sm" style={muted}>
          Check who each one goes to. Each goes with its PDF and the usual statement email.
          {noEmail > 0 && <span style={{ color: "#fbbf24" }}> {noEmail} ha{noEmail === 1 ? "s" : "ve"} no email address and won&apos;t be sent unless you add one.</span>}
        </p>
        {!rows ? <p className="text-sm" style={muted}>Loading…</p> : (
          <ul className="space-y-2">
            {rows.map(r => (
              <li key={r.id} className="rounded border p-2 space-y-1" style={{ borderColor: "var(--psg-card-border)" }}>
                <div className="flex items-center gap-2 text-sm">
                  <span className="font-medium text-white">{r.name}</span>
                  <span className="ml-auto text-xs" style={{ color: r.state === "sent" ? "#10b981" : r.state === "failed" ? "#f87171" : "var(--psg-muted)" }}>
                    {r.state === "sent" ? "Sent" : r.state === "sending" ? "Sending…" : r.state === "failed" ? "Didn't send" : ""}
                  </span>
                </div>
                <label className="sr-only" htmlFor={`st-to-${r.id}`}>Email to for {r.name}</label>
                <input id={`st-to-${r.id}`} className={inp} style={inpStyle} value={r.to} disabled={running || r.state === "sent"} onChange={e => set(r.id, { to: e.target.value })} placeholder="accounts@client.co.uk" />
                {r.error && <p className="text-xs text-red-400">{r.error}</p>}
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={running} className="px-3 py-1.5 rounded text-sm border disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>{finished ? "Close" : "Cancel"}</button>
          {(!finished || ready > 0) && (
            <button type="button" onClick={sendAll} disabled={running || !ready} className="px-3 py-1.5 rounded text-sm font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{running ? "Sending…" : `Send ${ready}`}</button>
          )}
        </div>
      </div>
    </div>
  );
}
