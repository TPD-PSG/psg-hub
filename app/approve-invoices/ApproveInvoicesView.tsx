"use client";
// Supplier invoices to approve (6 Dec 2026). A budget owner (who raised the PO, the job's PM, the
// show's team, who set up the hire) checks each supplier invoice is right and approves it, or queries
// it with a note for Finance. Finance can see everyone's, send a queried one back, or pass one on.
import { useCallback, useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import { londonToday } from "@/lib/today";

type Row = {
  id: number; party: string; reference: string | null; description: string; forWhat: string | null;
  net: number; vat: number; gross: number; issueDate: string | null; dueDate: string | null; paid: boolean;
  approval: string; approvalNote: string | null; approvedAt: string | null; approvedBy: string | null; whoApproves: string;
  file: { name: string } | null;
};
type Data = { finance: boolean; counts: { waiting: number; queried: number }; invoices: Row[] };

const SHOWS = [["waiting", "To approve"], ["queried", "Queried"], ["done", "Approved"]] as const;
const inp = "w-full rounded px-2.5 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const btn = "px-3 py-1.5 rounded text-xs font-semibold border disabled:opacity-50";

export default function ApproveInvoicesView() {
  const [show, setShow] = useState<(typeof SHOWS)[number][0]>("waiting");
  const [all, setAll] = useState(false);
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [staff, setStaff] = useState<{ id: number; name: string }[]>([]);

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let live = true;
    fetch(`/api/invoice-approvals?show=${show}${all ? "&all=1" : ""}`)
      .then(async r => {
        const j = await r.json().catch(() => ({}));
        if (!live) return;
        if (!r.ok) { setErr(j.error ?? "Couldn't load the invoices"); return; }
        setErr(""); setData(j);
      })
      .catch(() => { if (live) setErr("Couldn't load the invoices"); });
    return () => { live = false; };
  }, [show, all, tick]);
  useEffect(() => {
    if (!data?.finance || staff.length) return;
    fetch("/api/users?staff=1").then(r => (r.ok ? r.json() : [])).then(d => { if (Array.isArray(d)) setStaff(d); }).catch(() => {});
  }, [data?.finance, staff.length]);

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-4">
      <div>
        <h1 className="text-xl font-bold text-white">Invoices to approve</h1>
        <p className="text-sm" style={muted}>Supplier invoices for your purchase orders, jobs, shows and hires. Check each one is right (the goods came, the price matches) and approve it so Finance can pay it, or query it and say what&apos;s wrong.</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Which invoices" className="flex flex-wrap gap-1">
          {SHOWS.map(([k, l]) => {
            const n = k === "done" ? undefined : data?.counts[k];
            return (
              <button key={k} role="tab" type="button" aria-selected={show === k} onClick={() => setShow(k)} className="px-3 py-1 rounded text-xs"
                style={{ backgroundColor: show === k ? "rgba(91,141,239,0.2)" : "transparent", color: show === k ? "#fff" : "var(--psg-muted)" }}>
                {l}{n ? ` (${n})` : ""}
              </button>
            );
          })}
        </div>
        {data?.finance && (
          <label className="ml-auto flex items-center gap-2 text-xs" style={muted}>
            <input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Everyone&apos;s, not just mine
          </label>
        )}
      </div>
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      {data && !data.invoices.length && (
        <p className="text-sm rounded-lg border p-4" style={{ ...card, ...muted }}>
          {show === "waiting" ? "Nothing waiting for you to approve." : show === "queried" ? "Nothing queried." : "Nothing approved in the last 60 days."}
        </p>
      )}
      <ul className="space-y-3">
        {data?.invoices.map(r => <InvoiceCard key={r.id} r={r} finance={data.finance} all={all} staff={staff} onDone={load} />)}
      </ul>
    </div>
  );
}

function InvoiceCard({ r, finance, all, staff, onDone }: { r: Row; finance: boolean; all: boolean; staff: { id: number; name: string }[]; onDone: () => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [passTo, setPassTo] = useState("");
  const overdue = r.dueDate && !r.paid && r.dueDate.slice(0, 10) < londonToday();

  async function act(action: string, extra: Record<string, unknown> = {}) {
    setBusy(true); setErr("");
    const res = await fetch(`/api/invoice-approvals/${r.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, note, ...extra }) });
    setBusy(false);
    if (!res.ok) { setErr((await res.json().catch(() => ({}))).error ?? "That didn't work"); return; }
    setNote(""); onDone();
  }

  return (
    <li className="rounded-lg border p-4 space-y-3" style={card} aria-label={`${r.party} invoice ${r.reference ?? ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-white">{r.party}{r.reference && <span className="font-normal" style={muted}> · {r.reference}</span>}</p>
          {r.forWhat && <p className="text-sm text-white">For {r.forWhat}</p>}
          <p className="text-sm" style={muted}>{r.description}</p>
          <p className="text-xs mt-1" style={muted}>
            {r.issueDate ? `Dated ${fmtDate(r.issueDate)}` : "No date"}{r.dueDate && <> · <span style={overdue ? { color: "#f87171" } : undefined}>due {fmtDate(r.dueDate)}</span></>}
            {(all || finance) && r.approval !== "approved" && <> · for {r.whoApproves} to approve</>}
            {r.approval === "approved" && r.approvedBy && <> · approved by {r.approvedBy}{r.approvedAt ? ` on ${fmtDate(r.approvedAt)}` : ""}</>}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-lg font-semibold text-white">{fmtMoney(r.gross)}</p>
          <p className="text-xs" style={muted}>{fmtMoney(r.net)} + VAT {fmtMoney(r.vat)}</p>
          {r.file && <a href={`/api/invoice-approvals/${r.id}/file`} target="_blank" rel="noopener noreferrer" className="text-xs underline" style={{ color: "var(--psg-blue)" }}>Open their invoice</a>}
        </div>
      </div>

      {r.approvalNote && (
        <p className="text-sm rounded px-3 py-2" style={{ backgroundColor: r.approval === "queried" ? "rgba(251,191,36,0.12)" : "rgba(255,255,255,0.05)", color: r.approval === "queried" ? "#fbbf24" : "var(--psg-muted)" }}>
          {r.approval === "queried" ? "Queried: " : "Note: "}{r.approvalNote}
        </p>
      )}

      {r.approval !== "approved" && (
        <div className="space-y-2">
          <label className="block text-xs" style={muted}>
            {r.approval === "queried" && finance ? "Answer (goes back with it)" : "Note (needed to query it)"}
            <textarea rows={2} value={note} onChange={e => setNote(e.target.value)} className={`${inp} mt-1`} style={inpStyle}
              placeholder={r.approval === "queried" && finance ? "e.g. Credit note asked for; the rest is right" : "e.g. Only 8 of the 10 panels came"} />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={busy} onClick={() => act("approve")} className={btn} style={{ backgroundColor: "#16a34a", borderColor: "#16a34a", color: "#fff" }}>Approve</button>
            {r.approval === "waiting" && <button type="button" disabled={busy} onClick={() => act("query")} className={btn} style={{ borderColor: "#fbbf24", color: "#fbbf24" }}>Query it</button>}
            {finance && r.approval === "queried" && <button type="button" disabled={busy} onClick={() => act("again")} className={btn} style={{ borderColor: "var(--psg-blue)", color: "#fff" }}>Send back to {r.whoApproves}</button>}
            {finance && (
              <span className="flex items-center gap-1 ml-auto">
                <label className="sr-only" htmlFor={`pass-${r.id}`}>Ask someone else to approve it</label>
                <select id={`pass-${r.id}`} value={passTo} onChange={e => setPassTo(e.target.value)} className="rounded px-2 py-1.5 text-xs text-white border" style={inpStyle}>
                  <option value="">Ask someone else…</option>
                  {staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <button type="button" disabled={busy || !passTo} onClick={() => act("pass", { userId: Number(passTo) })} className={btn} style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Ask</button>
              </span>
            )}
          </div>
          {err && <p role="alert" className="text-xs text-red-400">{err}</p>}
        </div>
      )}
    </li>
  );
}
