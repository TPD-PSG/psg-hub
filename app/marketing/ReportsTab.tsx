"use client";
// Marketing › Reports (stage 2a, 6 Dec 2026): the weekly summaries (Mondays) and monthly full reports
// (the 1st, with a PDF), kept as they were sent. Admins choose who gets them by email, and can make
// and send the latest one now.
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { adCell, change, channelName, leadLine, salesLine, type ReportData } from "@/lib/marketingReportsCore";
import { card, muted } from "./marketingTypes";
import ResultsPanel from "./ResultsPanel"; // content mix and results by post, 14 Dec 2026

type Row = { id: number; kind: "weekly" | "monthly"; label: string; sentAt: string | null; sentTo: string | null; totals: ReportData["totals"] };
type List = { admin: boolean; recipients: { id: number; name: string; email: string | null }[]; reports: Row[] };
const n = (x: number) => x.toLocaleString("en-GB");

export default function ReportsTab() {
  const [list, setList] = useState<List | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<(ReportData & { id: number; sentAt: string | null; sentTo: string | null }) | null>(null);
  const [staff, setStaff] = useState<{ id: number; name: string }[]>([]);
  const [picking, setPicking] = useState<number[] | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/marketing/reports");
    const x = await r.json().catch(() => ({}));
    if (!r.ok) { setError(x.error ?? "Couldn't load the reports"); return; }
    setList(x);
  }, []);
  const show = useCallback(async (id: number) => {
    const r = await fetch(`/api/marketing/reports/${id}`);
    if (r.ok) setOpen(await r.json());
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads from the server on open
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const id = Number(new URL(window.location.href).searchParams.get("report"));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- opens the report named in the address (from the email)
    if (id) show(id);
  }, [show]);
  useEffect(() => {
    if (!list?.admin) return;
    fetch("/api/users?staff=1").then(r => (r.ok ? r.json() : [])).then(x => { if (Array.isArray(x)) setStaff(x); }).catch(() => {});
  }, [list?.admin]);

  async function make(kind: "weekly" | "monthly", send: boolean, again = false) {
    if (send && !(await confirmDialog(`Email ${kind === "weekly" ? "last week's summary" : "last month's report"} to ${list?.recipients.map(r => r.name).join(", ") || "nobody yet"}${again ? " again" : ""}?`))) return;
    setBusy(true);
    const r = await fetch("/api/marketing/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, send, again }) });
    const x = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { await alertDialog(x.error ?? "Couldn't make it"); return; }
    if (send) await alertDialog(x.sent?.sent?.length ? `Sent to ${x.sent.sent.join(", ")}.` : x.sent?.skipped ?? "Not sent");
    await load(); show(x.id);
  }
  async function saveRecipients() {
    if (!picking) return;
    const r = await fetch("/api/marketing/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reportUserIds: picking }) });
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't save"); return; }
    setPicking(null); load();
  }

  if (error) return <p className="text-sm" style={muted}>{error}</p>;
  if (!list) return <p className="text-sm" style={muted}>Loading…</p>;
  return (
    <div className="space-y-6">
      <ResultsPanel />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="text-sm space-y-1">
          <p style={muted}>A weekly summary every Monday and a full report on the 1st of each month (with a PDF), by email.</p>
          <p className="text-white">Emailed to: {list.recipients.length ? list.recipients.map(r => r.name).join(", ") : <span style={muted}>nobody yet</span>}
            {list.admin && <button onClick={() => setPicking(list.recipients.map(r => r.id))} className="ml-2 text-xs text-blue-400 hover:text-blue-300">Change</button>}</p>
        </div>
        {list.admin && (
          <div className="flex flex-wrap gap-2 text-sm">
            <button disabled={busy} onClick={() => make("weekly", false)} className="px-3 py-2 border hover:bg-white/5 text-white disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)" }}>Make last week&apos;s summary</button>
            <button disabled={busy} onClick={() => make("monthly", false)} className="px-3 py-2 border hover:bg-white/5 text-white disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)" }}>Make last month&apos;s report</button>
          </div>
        )}
      </div>

      {picking && (
        <div className="border p-4 text-sm space-y-3" style={card}>
          <div className="font-semibold text-white">Who gets the marketing reports</div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-64 overflow-y-auto">
            {staff.map(s => (
              <label key={s.id} className="flex items-center gap-2 text-white">
                <input type="checkbox" className="w-4 h-4" checked={picking.includes(s.id)} onChange={e => setPicking(e.target.checked ? [...picking, s.id] : picking.filter(x => x !== s.id))} />{s.name}
              </label>
            ))}
          </div>
          <div className="flex gap-3">
            <button onClick={saveRecipients} className="px-4 py-2 font-medium text-white" style={{ backgroundColor: "var(--psg-blue)" }}>Save</button>
            <button onClick={() => setPicking(null)} style={muted}>Cancel</button>
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] gap-4">
        <div className="border" style={card}>
          {list.reports.length === 0 && <p className="p-4 text-sm" style={muted}>None yet. The first weekly summary comes on Monday.</p>}
          {list.reports.map(r => (
            <button key={r.id} onClick={() => show(r.id)} className="w-full text-left px-4 py-3 border-b hover:bg-white/5 text-sm" style={{ borderColor: "var(--psg-card-border)", backgroundColor: open?.id === r.id ? "rgba(255,255,255,0.06)" : undefined }}>
              <div className="flex justify-between gap-2"><span className="text-white font-medium">{r.kind === "monthly" ? "Monthly report" : "Weekly summary"}</span><span className="text-xs" style={muted}>{r.sentAt ? "Sent" : "Not sent"}</span></div>
              <div className="text-xs" style={muted}>{r.label} · {r.totals.posted} post{r.totals.posted === 1 ? "" : "s"}{r.totals.hasMetrics ? ` · reach ${n(r.totals.now.reach)}` : ""}</div>
            </button>
          ))}
        </div>

        {open ? (
          <div className="border p-5 text-sm space-y-4 min-w-0" style={card}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-white">{open.kind === "monthly" ? "Monthly marketing report" : "Weekly marketing summary"}</h2>
                <div className="text-xs" style={muted}>{open.label} · {open.sentAt ? `sent ${new Date(open.sentAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}${open.sentTo ? ` to ${open.sentTo}` : ""}` : "not sent"}</div>
              </div>
              <div className="flex gap-3 text-xs">
                <a href={`/api/marketing/reports/${open.id}/pdf`} target="_blank" rel="noreferrer" className="text-blue-400 hover:text-blue-300">PDF</a>
                {list.admin && <button disabled={busy} onClick={() => make(open.kind, true, !!open.sentAt)} className="text-blue-400 hover:text-blue-300">{open.sentAt ? "Send again" : "Send now"}</button>}
              </div>
            </div>
            <p className="text-white">
              <b>{open.totals.posted}</b> post{open.totals.posted === 1 ? "" : "s"} went out{open.totals.failed ? <>, <span className="text-red-400">{open.totals.failed} failed</span></> : null}{open.totals.waiting ? `, ${open.totals.waiting} waiting` : ""}.
              {open.totals.hasMetrics ? ` Reach ${n(open.totals.now.reach)} (${change(open.totals.now.reach, open.totals.before.reach) || "no earlier figure"}), engagement ${n(open.totals.now.engagement)} (${change(open.totals.now.engagement, open.totals.before.engagement) || "no earlier figure"}).` : ""}
            </p>
            {!open.totals.hasMetrics && <p className="text-xs" style={muted}>Reach and engagement fill in once LinkedIn and Meta are connected.</p>}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs" style={muted}><th className="py-1.5 pr-3">Brand</th><th className="pr-3">Posts</th><th className="pr-3">Reach</th><th className="pr-3">Engagement</th><th className="pr-3">Clicks</th><th>Ad spend</th></tr></thead>
                <tbody>
                  {open.brands.map(b => (
                    <tr key={b.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                      <td className="py-1.5 pr-3 text-white">{b.name}</td>
                      <td className="pr-3 text-white">{b.posted}{b.failed ? <span className="text-red-400"> ({b.failed} failed)</span> : null}</td>
                      {(["reach", "engagement", "clicks"] as const).map(k => <td key={k} className="pr-3 text-white">{b.hasMetrics ? <>{n(b.now[k])} <span className="text-xs" style={muted}>{change(b.now[k], b.before[k])}</span></> : <span style={muted}>—</span>}</td>)}
                      <td className="text-white">{adCell(b)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {open.brands.some(b => b.top.length) && (
              <div>
                <div className="text-xs mb-1" style={muted}>What went out</div>
                <ul className="space-y-1">
                  {open.brands.flatMap(b => b.top.map((t, i) => (
                    <li key={`${b.id}-${i}`} className="text-white">{b.name} · {channelName(t.channel)} · {t.url ? <a href={t.url} target="_blank" rel="noreferrer" className="text-blue-400 hover:text-blue-300">{t.title}</a> : t.title}</li>
                  )))}
                </ul>
              </div>
            )}
            {open.leads && <p className="text-white">{leadLine(open.leads)}</p>}
            {open.sales && <p className="text-white">{salesLine(open.sales)}</p>}
            {open.nextBatch && <p className="text-white">Next week&apos;s batch: {open.nextBatch.posts} post{open.nextBatch.posts === 1 ? "" : "s"}, {open.nextBatch.approved ? "approved" : "waiting for approval"}.</p>}
            <p className="text-xs" style={muted}>Not in reports yet: {open.notYet.join("; ")}.</p>
          </div>
        ) : (
          <div className="border p-5 text-sm" style={{ ...card, ...muted }}>Pick a report to see it.</div>
        )}
      </div>
    </div>
  );
}
