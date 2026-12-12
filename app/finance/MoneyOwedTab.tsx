"use client";
// Money owed (5 Dec 2026): unpaid sales invoices and invoiced PM fees, aged, per company or the whole
// group. Open one to see its chases, note a call, draft a reminder to check and send, or mark it paid.
import { Fragment, useCallback, useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import { BUCKETS, type BucketKey } from "@/lib/moneyOwed";
import { londonToday } from "@/lib/today";

type Row = {
  key: string; kind: "inv" | "fee"; id: number; party: string; reference: string | null; description: string; production: string | null;
  entity: { id: number; name: string } | null; issueDate: string | null; due: string | null; daysOver: number; bucket: BucketKey; gross: number;
  email: string | null; chases: number; emailsSent: number; lastChase: { at: string; kind: string; text: string; by: string | null } | null;
};
type Data = { rows: Row[]; totals: Record<BucketKey | "all", number>; entities: { id: number; name: string; shortName: string | null }[] };
type Chase = { id: number; kind: string; text: string; emailedTo: string | null; at: string; by: { name: string } | null };

const inp = "w-full rounded px-2.5 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const BUCKET_COLOUR: Record<BucketKey, string> = { not_due: "var(--psg-muted)", d1_30: "#fbbf24", d31_60: "#fb923c", d61_90: "#f87171", d90: "#ef4444" };

export default function MoneyOwedTab({ onChanged }: { onChanged?: () => void }) {
  const [entity, setEntity] = useState("all");
  const [bucket, setBucket] = useState<BucketKey | "all">("all");
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  // bring the opened row into view; stable, so it only runs when a row opens
  const scrollTo = useCallback((el: HTMLTableRowElement | null) => el?.scrollIntoView({ block: "nearest", behavior: "smooth" }), []);

  const load = useCallback(async () => {
    const r = await fetch(`/api/finance/money-owed${entity === "all" ? "" : `?entity=${entity}`}`).catch(() => null);
    if (!r?.ok) { setErr("Couldn't load what's owed."); return; }
    setErr(""); setData(await r.json());
  }, [entity]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the list when the company changes
  useEffect(() => { void load(); }, [load]);

  const rows = (data?.rows ?? []).filter(r => bucket === "all" || r.bucket === bucket);
  const overdue = data ? data.totals.all - data.totals.not_due : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Company">
        {[{ id: "all", name: "Whole group" }, ...(data?.entities ?? []).map(e => ({ id: String(e.id), name: e.shortName || e.name })), { id: "none", name: "No company set" }].map(e => (
          <button key={e.id} type="button" onClick={() => { setEntity(e.id); setOpen(null); }} aria-pressed={entity === e.id} className="px-3 py-1 rounded text-xs"
            style={{ backgroundColor: entity === e.id ? "rgba(91,141,239,0.2)" : "transparent", color: entity === e.id ? "#fff" : "var(--psg-muted)" }}>{e.name}</button>
        ))}
      </div>
      {err && <p className="text-sm text-red-400">{err}</p>}

      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <button type="button" onClick={() => setBucket("all")} aria-pressed={bucket === "all"} className="rounded-lg border p-3 text-left" style={{ ...card, outline: bucket === "all" ? "2px solid var(--psg-blue)" : undefined }}>
            <span className="block text-xs" style={muted}>Owed to us</span>
            <span className="block text-lg font-semibold text-white">{fmtMoney(data.totals.all)}</span>
            <span className="block text-xs" style={{ color: overdue > 0 ? "#f87171" : "var(--psg-muted)" }}>{fmtMoney(overdue)} overdue</span>
          </button>
          {BUCKETS.map(b => (
            <button key={b.key} type="button" onClick={() => setBucket(b.key)} aria-pressed={bucket === b.key} className="rounded-lg border p-3 text-left" style={{ ...card, outline: bucket === b.key ? "2px solid var(--psg-blue)" : undefined }}>
              <span className="block text-xs" style={{ color: BUCKET_COLOUR[b.key] }}>{b.label}</span>
              <span className="block text-lg font-semibold text-white">{fmtMoney(data.totals[b.key])}</span>
              <span className="block text-xs" style={muted}>{data.rows.filter(r => r.bucket === b.key).length} invoice{data.rows.filter(r => r.bucket === b.key).length === 1 ? "" : "s"}</span>
            </button>
          ))}
        </div>
      )}

      {data && !rows.length && <p className="text-sm rounded-lg border p-4" style={{ ...card, ...muted }}>{data.rows.length ? "Nothing in this group." : "Nothing is owed to us here. Sales invoices that have been sent, and PM fee stages marked invoiced, show here until they're paid."}</p>}

      {rows.length > 0 && (
        <div className="rounded-lg border overflow-x-auto" style={card}>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs" style={muted}>
              <th className="px-3 py-2 font-medium">Who</th><th className="px-3 py-2 font-medium">Invoice</th><th className="px-3 py-2 font-medium">Due</th>
              <th className="px-3 py-2 font-medium text-right">Amount</th><th className="px-3 py-2 font-medium">Last chased</th>
            </tr></thead>
            <tbody>
              {rows.map(r => (
                <Fragment key={r.key}>
                <tr ref={open === r.key ? scrollTo : undefined} className="border-t cursor-pointer hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", backgroundColor: open === r.key ? "rgba(91,141,239,0.08)" : undefined }} onClick={() => setOpen(open === r.key ? null : r.key)}>
                  <td className="px-3 py-2"><button type="button" className="text-white font-medium text-left underline-offset-2 hover:underline" aria-expanded={open === r.key}>{r.party}</button>
                    {entity === "all" && <span className="block text-xs" style={muted}>{r.entity?.name ?? "No company set"}</span>}</td>
                  <td className="px-3 py-2"><span className="text-white">{r.reference ?? (r.kind === "fee" ? "PM fee" : "No number")}</span><span className="block text-xs truncate max-w-[16rem]" style={muted}>{r.kind === "fee" ? `${r.production} · ${r.description.replace(/^PM fee: /, "")}` : r.description}</span></td>
                  <td className="px-3 py-2 whitespace-nowrap"><span className="text-white">{fmtDate(r.due)}</span>
                    <span className="block text-xs" style={{ color: BUCKET_COLOUR[r.bucket] }}>{r.daysOver > 0 ? `${r.daysOver} day${r.daysOver === 1 ? "" : "s"} over` : r.daysOver === 0 ? "Due today" : `In ${-r.daysOver} day${r.daysOver === -1 ? "" : "s"}`}</span></td>
                  <td className="px-3 py-2 text-right text-white whitespace-nowrap">{fmtMoney(r.gross)}</td>
                  <td className="px-3 py-2 text-xs" style={muted}>{r.lastChase ? <>{fmtDate(r.lastChase.at)}{r.lastChase.kind === "email" ? " · emailed" : ""}<span className="block truncate max-w-[14rem]">{r.lastChase.text}</span></> : "Not yet"}</td>
                </tr>
                {/* its details open just below it (7 Dec 2026) */}
                {open === r.key && (
                  <tr style={{ backgroundColor: "rgba(91,141,239,0.04)" }}><td colSpan={5} className="px-3 pb-3 pt-1"><OwedPanel key={r.key} row={r} onClose={() => setOpen(null)} onChanged={() => { void load(); onChanged?.(); }} /></td></tr>
                )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

    </div>
  );
}

function OwedPanel({ row, onClose, onChanged }: { row: Row; onClose: () => void; onChanged: () => void }) {
  const [chases, setChases] = useState<Chase[] | null>(null);
  const [note, setNote] = useState("");
  const [draft, setDraft] = useState<{ to: string; subject: string; body: string; from: string | null } | null>(null);
  const [paidOn, setPaidOn] = useState(() => londonToday());
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const loadChases = useCallback(async () => {
    const r = await fetch(`/api/finance/money-owed/chase?key=${row.key}`).catch(() => null);
    if (r?.ok) setChases((await r.json()).chases);
  }, [row.key]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads this invoice's chases when it opens
  useEffect(() => { void loadChases(); }, [loadChases]);

  async function post(url: string, body: object, what: string) {
    setBusy(what); setErr(""); setMsg("");
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: row.key, ...body }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy("");
    if (!r?.ok) { setErr(j.error ?? "That didn't work. Try again."); return null; }
    return j;
  }
  async function addNote() {
    if (!note.trim()) return;
    if (await post("/api/finance/money-owed/chase", { text: note }, "note")) { setNote(""); void loadChases(); onChanged(); }
  }
  async function startDraft() {
    setBusy("draft"); setErr("");
    const r = await fetch(`/api/finance/money-owed/reminder?key=${row.key}`).catch(() => null);
    setBusy("");
    if (!r?.ok) { setErr("Couldn't draft a reminder."); return; }
    setDraft(await r.json());
  }
  async function send() {
    if (!draft) return;
    const j = await post("/api/finance/money-owed/reminder", { to: draft.to, subject: draft.subject, body: draft.body }, "send");
    if (j) { setDraft(null); setMsg(`Sent to ${draft.to}${j.sentFrom && j.sentFrom !== "the Hub" ? ` from ${j.sentFrom}` : ""}.`); void loadChases(); onChanged(); }
  }
  async function markPaid() {
    if (await post("/api/finance/money-owed/paid", { date: paidOn }, "paid")) { onChanged(); onClose(); }
  }

  return (
    <section className="rounded-lg border p-4 space-y-4" style={card} aria-label={`${row.party}, ${fmtMoney(row.gross)}`}>
      <div className="flex justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-semibold text-white">{row.party} · {fmtMoney(row.gross)}</h3>
          <p className="text-xs" style={muted}>{row.reference ? `${row.reference} · ` : ""}{row.description}{row.entity ? ` · ${row.entity.name}` : ""} · issued {fmtDate(row.issueDate)} · due {fmtDate(row.due)}</p>
        </div>
        <button type="button" onClick={onClose} className="text-xs px-3 py-1 rounded border h-fit" style={{ ...muted, borderColor: "var(--psg-card-border)" }}>Close</button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2 min-w-0">
          <h4 className="text-xs font-semibold uppercase tracking-wide" style={muted}>Chases</h4>
          {chases === null ? <p className="text-xs" style={muted}>Loading…</p> : !chases.length ? <p className="text-xs" style={muted}>Not chased yet.</p> : (
            <ul className="space-y-1.5 max-h-56 overflow-auto">
              {chases.map(c => (
                <li key={c.id} className="text-sm"><span className="text-white">{c.text}</span>
                  <span className="block text-xs" style={muted}>{fmtDate(c.at)}{c.by ? ` · ${c.by.name}` : ""}{c.emailedTo ? ` · to ${c.emailedTo}` : ""}</span></li>
              ))}
            </ul>
          )}
          <label className="block"><span className="sr-only">Note a chase</span>
            <textarea className={inp} style={inpStyle} rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder='e.g. "Rang Sam, paying Friday"' /></label>
          <button type="button" disabled={!!busy || !note.trim()} onClick={() => void addNote()} className="text-sm px-3 py-1.5 rounded text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy === "note" ? "Saving…" : "Add note"}</button>
        </div>

        <div className="space-y-3 min-w-0">
          {!draft ? (
            <div className="space-y-1">
              <button type="button" disabled={!!busy} onClick={() => void startDraft()} className="text-sm px-3 py-1.5 rounded text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy === "draft" ? "Drafting…" : row.emailsSent ? "Draft another reminder" : "Draft a reminder email"}</button>
              <p className="text-xs" style={muted}>You&apos;ll see it to check and change before anything is sent.{row.emailsSent ? ` ${row.emailsSent} sent so far, so this one is firmer.` : ""}</p>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block"><span className="block text-xs mb-1" style={muted}>To</span>
                <input type="email" multiple className={inp} style={inpStyle} value={draft.to} onChange={e => setDraft({ ...draft, to: e.target.value })} placeholder="their accounts email (several: separate with commas)" /></label>
              <label className="block"><span className="block text-xs mb-1" style={muted}>Subject</span>
                <input className={inp} style={inpStyle} value={draft.subject} onChange={e => setDraft({ ...draft, subject: e.target.value })} /></label>
              <label className="block"><span className="block text-xs mb-1" style={muted}>Message</span>
                <textarea className={inp} style={inpStyle} rows={9} value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value })} /></label>
              <p className="text-xs" style={muted}>{draft.from ? `Sent from ${draft.from}, so it's in its Sent Items and replies go there.` : "Sent from the Hub, with replies coming to you."}</p>
              <div className="flex gap-2">
                <button type="button" disabled={!!busy || !draft.to.trim()} onClick={() => void send()} className="text-sm px-3 py-1.5 rounded text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy === "send" ? "Sending…" : "Send"}</button>
                <button type="button" onClick={() => setDraft(null)} className="text-sm px-3 py-1.5 rounded border" style={{ ...muted, borderColor: "var(--psg-card-border)" }}>Cancel</button>
              </div>
            </div>
          )}
          <div className="flex items-end gap-2 flex-wrap border-t pt-3" style={{ borderColor: "var(--psg-card-border)" }}>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Paid on</span>
              <input type="date" className={inp} style={inpStyle} value={paidOn} max={londonToday()} onChange={e => setPaidOn(e.target.value)} /></label>
            <button type="button" disabled={!!busy} onClick={() => void markPaid()} className="text-sm px-3 py-1.5 rounded border text-white disabled:opacity-50" style={{ borderColor: "rgb(74,222,128)" }}>{busy === "paid" ? "Saving…" : "Mark paid"}</button>
          </div>
        </div>
      </div>
      {msg && <p className="text-sm" style={{ color: "rgb(74,222,128)" }} role="status">{msg}</p>}
      {err && <p className="text-sm text-red-400" role="alert">{err}</p>}
    </section>
  );
}
