"use client";
// Inter-company charges, one month (stage 2, 11 Dec 2026): what PSG charges TWS, what TWS charges PSG,
// and the net. Drafted on the 1st from the rules; one-off lines added here with a note. Apps development stage 7
// (15 Dec 2026): the same for PSG and Ticketnest Ltd, one pair at a time (partner).
import { useCallback, useEffect, useState } from "react";
import { fmtDate, fmtDateTime, fmtMoney } from "@/lib/format";
import { confirmDialog } from "@/components/Dialogs";
import { Modal } from "@/components/Modal";
import { CO_NAME, CO_SHORT, monthName, other, type Co, type Partner, type Totals } from "@/lib/intercompanyCore";

export type IcLine = { id: number; ruleId: number | null; kind: string; from: Co; name: string; detail: string | null; base: number | null; percent: number | null; net: number; vatRate: number; vat: number; salesNominal: string | null; purchaseNominal: string | null; source: string; sourceId: number | null; sourceRef: string | null; sourceDate: string | null; excluded: boolean; note: string | null; createdBy: string | null; createdAt: string };
type Numbers = { psgSalesNo: string | null; twsPurchaseNo: string | null; twsSalesNo: string | null; psgPurchaseNo: string | null; contraRef: string | null };
type Approval = { by: string | null; byId: number | null; at: string } | null;
type Party = { name: string; shortName: string | null; address: string | null; companyNumber: string | null; vatNumber: string | null; logoUrl: string | null };
export type MonthView = { month: string; partner: Partner; current: string; months: { month: string; status: string }[]; canEdit: boolean; me: { id: number; approverFor: Co[] }; parties: Partial<Record<Co, Party>> & { PSG: Party } } & (
  | { drafted: false }
  | {
    drafted: true; id: number; status: string; draftedAt: string; draftedBy: string | null; editable: boolean; lines: IcLine[]; totals: Totals;
    approvals: Partial<Record<Co, Approval>>; approvedAt: string | null; dueDate: string | null; approvers: Partial<Record<Co, string[]>>;
    events: { id: number; at: string; by: string | null; text: string; comment?: boolean }[];
    finance: {
      sentAt: string | null; sentBy: string | null; taskId: number | null; numbers: Numbers;
      invoicedAt: string | null; invoicedBy: string | null; paidAt: string | null; paidBy: string | null; paidNote: string | null; late: boolean;
    };
  }
);

const inp = "w-full rounded px-2.5 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const btn = "px-3 py-1.5 rounded text-sm font-medium border disabled:opacity-50";
const primary = { backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "#fff" };
const quiet = { borderColor: "var(--psg-card-border)", color: "#fff" };
const bd = { borderColor: "var(--psg-card-border)" };
const errOf = async (r: Response) => (await r.json().catch(() => ({}))).error ?? "That didn't work";
const FULL = CO_NAME;
const S = CO_SHORT;
const KIND_LABEL: Record<string, string> = { staff: "Shared staff", mgmt: "Management time", fixed: "Fixed", storage: "Storage", bill: "Bill", ads: "Marketing: ads", mkt_team: "Marketing: team", mkt_tool: "Marketing: tools", dev: "App build time", oneoff: "One-off" };
/** The address of a month's data for a pair; PSG ↔ TWS keeps the old one. */
export const monthUrl = (month: string, partner: Partner) => `/api/intercompany/months?month=${month}${partner === "TWS" ? "" : `&with=${partner}`}`;

/** Where a line came from, in words, with a link where there's somewhere to go. */
function Source({ l, onRules }: { l: IcLine; onRules?: () => void }) {
  if (l.source === "rule") return onRules ? <button type="button" className="underline" onClick={onRules}>Rule</button> : <span>Rule</span>;
  if (l.source === "oneoff") return <span>One-off{l.createdBy ? ` · ${l.createdBy}` : ""}</span>;
  if (l.source === "invoice") return <a className="underline" href={`/finance?tab=purchase&q=${encodeURIComponent(l.sourceRef || (l.detail ?? "").split(" · ")[0])}`}>Bill in the Hub</a>;
  if (l.source === "sage") return <span>Sage upload{l.createdBy ? ` · ${l.createdBy}` : ""}</span>;
  if (l.source === "ads") return <a className="underline" href="/marketing">Marketing</a>;
  if (l.source === "dev") return <span>Apps dev schedule</span>;
  return <span>{l.source}</span>;
}

export default function IntercompanyMonth({ month, setMonth, onRules, partner = "TWS" }: { month: string; setMonth: (m: string) => void; onRules?: () => void; partner?: Partner }) {
  const P = partner;
  const [v, setV] = useState<MonthView | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [comment, setComment] = useState("");
  const [uploaded, setUploaded] = useState<{ added: number; already: number; skipped: number; unmatched: { line: number; supplier: string; reference: string | null; net: number }[] } | null>(null);
  const load = useCallback(() => {
    fetch(monthUrl(month, partner)).then(async r => { if (!r.ok) setErr(await errOf(r)); else { setErr(""); setV(await r.json()); } }).catch(() => setErr("Couldn't load the month"));
  }, [month, partner]);
  useEffect(() => { load(); }, [load]);

  const act = async (url: string, init: RequestInit) => {
    setBusy(true); setErr("");
    // every change says which pair it's for
    const body = init.body && typeof init.body === "string" ? JSON.stringify({ ...JSON.parse(init.body), partner }) : init.method && init.method !== "GET" && init.method !== "DELETE" ? JSON.stringify({ partner }) : init.body;
    const r = await fetch(url, { ...init, body, headers: { "Content-Type": "application/json" } });
    setBusy(false);
    if (!r.ok) { setErr(await errOf(r)); return false; }
    load(); return true;
  };
  if (!v) return err ? <p role="alert" className="text-sm text-red-400">{err}</p> : <p className="text-sm" style={muted}>Loading…</p>;

  const picker = (
    <label className="text-sm flex items-center gap-2" style={muted}>Month
      <select className={inp + " w-auto"} style={inpStyle} value={month} onChange={e => setMonth(e.target.value)}>
        {[...new Set([v.current, month, ...v.months.map(m => m.month)])].sort().reverse().map(m => <option key={m} value={m}>{monthName(m)}</option>)}
      </select>
    </label>
  );

  if (!v.drafted) {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">{picker}</div>
        {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
        <div className="rounded-lg border p-4 space-y-2" style={card}>
          <p className="text-sm text-white">{monthName(month)} hasn&apos;t been drafted yet.</p>
          <p className="text-sm" style={muted}>The Hub drafts each month on the 1st from the rules, once there are some. You can draft it now.</p>
          {v.canEdit && <button type="button" className={btn} style={primary} disabled={busy} onClick={() => act("/api/finance/intercompany/months", { method: "POST", body: JSON.stringify({ month }) })}>Draft {monthName(month)} from the rules</button>}
        </div>
      </div>
    );
  }

  const t = v.totals;
  const canChange = v.canEdit && v.editable;
  const side = (c: Co) => {
    const ls = v.lines.filter(l => l.from === c);
    const s = c === "PSG" ? t.psg : t.tws;
    return (
      <section className="rounded-lg border p-4" style={card} aria-labelledby={`ic-side-${c}`}>
        <div className="flex justify-between items-center gap-2 mb-2">
          <h3 id={`ic-side-${c}`} className="font-semibold text-white">{FULL[c]} → {FULL[other(c, P)]}</h3>
          <span className="text-xs px-2 py-0.5 rounded" style={{ backgroundColor: "var(--psg-dark-bg)", color: "var(--psg-muted)" }}>{s.count} line{s.count === 1 ? "" : "s"}</span>
        </div>
        {ls.length === 0 ? <p className="text-sm" style={muted}>Nothing this month.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs uppercase tracking-wider" style={muted}><th className="py-1.5 pr-3">Charge</th><th className="py-1.5 pr-3">What</th><th className="py-1.5 pr-3">From</th><th className="py-1.5 pr-3 text-right">Net</th><th className="py-1.5 pr-3 text-right">VAT</th>{canChange && <th />}</tr></thead>
              <tbody>
                {ls.map(l => (
                  <tr key={l.id} className={`border-t align-top${l.excluded ? " opacity-50" : ""}`} style={bd}>
                    <td className="py-2 pr-3"><span className="text-white font-medium">{l.name}</span><span className="block text-xs" style={muted}>{KIND_LABEL[l.kind] ?? l.kind}{l.excluded ? " · left out" : ""}</span></td>
                    <td className="py-2 pr-3" style={muted}>
                      {l.percent != null && l.base != null ? `${l.percent}% of ${fmtMoney(l.base)}` : l.detail ?? ""}
                      {l.percent != null && l.detail && <span className="block text-xs">{l.detail}</span>}
                      {l.note && <span className="block text-xs italic">“{l.note}”</span>}
                    </td>
                    <td className="py-2 pr-3 text-xs whitespace-nowrap" style={muted}><Source l={l} onRules={onRules} /></td>
                    <td className={`py-2 pr-3 text-right text-white whitespace-nowrap${l.excluded ? " line-through" : ""}`}>{fmtMoney(l.net)}</td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap" style={muted}>{fmtMoney(l.vat)}</td>
                    {canChange && <td className="py-2 text-right">{l.excluded ? <button type="button" className="text-xs underline" style={muted} aria-label={`Put ${l.name} back`} onClick={() => act(`/api/finance/intercompany/lines/${l.id}`, { method: "PATCH", body: JSON.stringify({ action: "restore" }) })}>Put back</button> : l.source !== "rule" && l.source !== "dev" && <button type="button" className="text-xs underline" style={muted} aria-label={`Remove ${l.name}`} onClick={async () => { if (await confirmDialog(l.source === "oneoff" ? `Take "${l.name}" off ${monthName(month)}?` : `Leave this ${l.source === "ads" ? "ad spend" : "bill"} out of ${monthName(month)}? It stays listed, crossed out, and isn't added again. You can put it back.`, { confirmLabel: l.source === "oneoff" ? "Take off" : "Leave out", danger: true })) act(`/api/finance/intercompany/lines/${l.id}`, { method: "DELETE" }); }}>Remove</button>}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex justify-between border-t-2 pt-2 mt-1 text-sm" style={{ borderColor: "var(--psg-blue)" }}>
          <strong className="text-white">{S[c]} charges {S[other(c, P)]}</strong>
          <strong className="text-white">{fmtMoney(s.net)} + VAT {fmtMoney(s.vat)} = {fmtMoney(s.gross)}</strong>
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          {picker}
          <p className="text-xs mt-1" style={muted}>Drafted {fmtDateTime(v.draftedAt)} {v.draftedBy ? `by ${v.draftedBy}` : "by the Hub from the rules"}</p>
        </div>
        {canChange && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} style={quiet} disabled={busy} onClick={async () => { if (await confirmDialog("Redraft from today's rules? Lines from rules are put back as the rules now say. One-offs and bills stay.", { confirmLabel: "Redraft" })) act(`/api/finance/intercompany/months/${month}`, { method: "POST", body: JSON.stringify({ action: "redraft" }) }); }}>Redraft from the rules</button>
            <label className={btn + " cursor-pointer"} style={quiet}>
              Upload bills from Sage
              <input type="file" accept=".csv,text/csv" className="sr-only" onChange={async e => {
                const file = e.target.files?.[0]; e.target.value = "";
                if (!file) return;
                setBusy(true); setErr(""); setUploaded(null);
                const r = await fetch(`/api/finance/intercompany/months/${month}/sage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: await file.text(), partner }) });
                setBusy(false);
                if (!r.ok) setErr(await errOf(r)); else { setUploaded(await r.json()); load(); }
              }} />
            </label>
            <button type="button" className={btn} style={primary} onClick={() => setAdding(true)}>+ One-off charge</button>
          </div>
        )}
      </div>
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      {uploaded && (
        <div role="status" className="rounded-lg border p-3 text-sm" style={card}>
          <p className="text-white">From Sage: {uploaded.added} bill{uploaded.added === 1 ? "" : "s"} added{uploaded.already ? `, ${uploaded.already} already on a month` : ""}{uploaded.skipped ? `, ${uploaded.skipped} row${uploaded.skipped === 1 ? "" : "s"} that weren't bills skipped` : ""}.</p>
          {uploaded.unmatched.length > 0 && <>
            <p className="mt-1" style={muted}>{uploaded.unmatched.length} matched no bill rule, so weren&apos;t added. Add a rule for the supplier and upload again if any should be shared:</p>
            <ul className="mt-1 text-xs max-h-40 overflow-y-auto" style={muted}>{uploaded.unmatched.map(u => <li key={u.line}>Row {u.line}: {u.supplier}{u.reference ? ` · ${u.reference}` : ""} · {fmtMoney(u.net)}</li>)}</ul>
          </>}
          <button type="button" className="text-xs underline mt-1" style={muted} onClick={() => setUploaded(null)}>Hide</button>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label={`PSG charges ${S[P]}`} value={fmtMoney(t.psg.gross)} sub={`${t.psg.count} line${t.psg.count === 1 ? "" : "s"} · inc. VAT`} />
        <Stat label={`${S[P]} charges PSG`} value={fmtMoney(t.tws.gross)} sub={`${t.tws.count} line${t.tws.count === 1 ? "" : "s"} · inc. VAT`} />
        <Stat label={t.owes ? `Net: ${S[t.owes]} owes ${S[other(t.owes, P)]}` : "Net"} value={fmtMoney(t.netDue)} sub={t.owes ? "only this moves between the banks" : "nothing to pay"} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] items-start">
        <div className="space-y-4">
          {side("PSG")}
          {side(P)}
        </div>
        <div className="space-y-4">
          <section className="rounded-lg border p-4" style={card} aria-labelledby="ic-sage">
            <h3 id="ic-sage" className="font-semibold text-white mb-2">What finance raises in Sage</h3>
            <Row k="PSG Sage" v={`Sales invoice to ${S[P]} · ${fmtMoney(t.psg.gross)}`} />
            <Row k={`${S[P]} Sage`} v={`Purchase invoice from PSG · ${fmtMoney(t.psg.gross)}`} />
            <Row k={`${S[P]} Sage`} v={`Sales invoice to PSG · ${fmtMoney(t.tws.gross)}`} />
            <Row k="PSG Sage" v={`Purchase invoice from ${S[P]} · ${fmtMoney(t.tws.gross)}`} />
            <Row k="Both" v={t.owes ? `Contra, so only ${fmtMoney(t.netDue)} is paid (${S[t.owes]} to ${S[other(t.owes, P)]})` : "Contra: they cancel out"} />
          </section>
          <Steps v={v} busy={busy} act={act} month={month} />
          <section className="rounded-lg border p-4" style={card} aria-labelledby="ic-history">
            <h3 id="ic-history" className="font-semibold text-white mb-2">Comments and history</h3>
            <form className="flex flex-col gap-2 mb-3" onSubmit={async e => { e.preventDefault(); if (!comment.trim()) return; if (await act(`/api/intercompany/months/${month}`, { method: "POST", body: JSON.stringify({ action: "comment", text: comment }) })) setComment(""); }}>
              <textarea className={inp} style={inpStyle} rows={2} maxLength={2000} value={comment} onChange={e => setComment(e.target.value)}
                aria-label="Add a comment" placeholder="Ask about a charge or leave a note. Finance and both companies' approvers are told." />
              <div className="flex justify-end"><button type="submit" className={btn} style={primary} disabled={busy || !comment.trim()}>Add comment</button></div>
            </form>
            <ul className="space-y-2 text-sm max-h-72 overflow-y-auto">
              {v.events.map(e => (
                <li key={e.id} className="border-t pt-2" style={bd}>
                  {e.comment ? <span className="text-white whitespace-pre-wrap break-words"><span className="text-xs font-semibold mr-1.5" style={{ color: "var(--psg-blue)" }}>Comment</span>{e.text}</span> : <span className="text-white">{e.text}</span>}
                  <span className="block text-xs" style={muted}>{fmtDateTime(e.at)}{e.by ? ` · ${e.by}` : ""}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
      {adding && <OneOffForm month={month} partner={P} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />}
    </div>
  );
}

/** Draws and saves a month's statement PDF (here and on Past months). */
export async function saveStatement(v: MonthView & { drafted: true }) {
  const { makeIcStatement, icStatementName } = await import("@/lib/intercompanyPdf");
  const data = { month: v.month, partner: v.partner, status: v.status, parties: v.parties, lines: v.lines, approvals: v.approvals, dueDate: v.dueDate, numbers: v.finance.numbers };
  (await makeIcStatement(data)).save(icStatementName(data));
}

export const STATUS: Record<string, string> = { draft: "Draft", approved: "Approved", sent: "With finance", invoiced: "Invoiced", paid: "Paid" };

function Steps({ v, busy, act, month }: { v: MonthView & { drafted: true }; busy: boolean; act: (url: string, init: RequestInit) => Promise<boolean>; month: string }) {
  const [pdfBusy, setPdfBusy] = useState(false);
  const [invoicing, setInvoicing] = useState(false);
  const [paying, setPaying] = useState(false);
  const f = v.finance;
  const P = v.partner;
  const badge = (state: "done" | "waiting" | "next") => (
    <span className="text-xs font-semibold px-2 py-0.5 rounded whitespace-nowrap" style={state === "done" ? { backgroundColor: "#123B2C", color: "#7FE0A8" } : state === "waiting" ? { backgroundColor: "#2A2410", color: "#F2C46B" } : { backgroundColor: "var(--psg-dark-bg)", color: "var(--psg-muted)" }}>
      {state === "done" ? "Done" : state === "waiting" ? "Waiting" : "Next"}
    </span>
  );
  const step = (title: string, sub: string | null, state: "done" | "waiting" | "next") => (
    <div className="flex justify-between items-center gap-3 border-t py-2 text-sm" style={bd}>
      <span><strong className="text-white">{title}</strong>{sub && <span className="block text-xs" style={muted}>{sub}</span>}</span>{badge(state)}
    </div>
  );
  const draft = v.status === "draft";
  const preview = async () => {
    setPdfBusy(true);
    try {
      await saveStatement(v);
    } finally { setPdfBusy(false); }
  };
  return (
    <section className="rounded-lg border p-4" style={card} aria-labelledby="ic-steps">
      <div className="flex justify-between items-center mb-1">
        <h3 id="ic-steps" className="font-semibold text-white">Steps</h3>
        <span className="text-xs" style={muted}>{STATUS[v.status] ?? v.status}</span>
      </div>
      {step("Drafted", `${fmtDateTime(v.draftedAt)}${v.draftedBy ? ` · ${v.draftedBy}` : " · by the Hub"}`, "done")}
      {(["PSG", P] as Co[]).map(c => {
        const a = v.approvals[c] ?? null;
        const names = v.approvers[c] ?? [];
        return <div key={c}>{step(`Approved for ${S[c]}`, a ? `${a.by} · ${fmtDateTime(a.at)}` : names.length ? `by ${names.join(" or ")}` : "no approvers set: an admin sets them on Rules", a ? "done" : "waiting")}</div>;
      })}
      {step("Sent to finance", f.sentAt ? `${fmtDateTime(f.sentAt)}${f.sentBy ? ` · ${f.sentBy}` : ""}${f.taskId ? " · task made" : ""}` : draft ? "after both approve" : "ready to send", f.sentAt ? "done" : draft ? "next" : "waiting")}
      {step("Invoiced in Sage", f.invoicedAt ? `${fmtDateTime(f.invoicedAt)}${f.invoicedBy ? ` · ${f.invoicedBy}` : ""}` : `PSG and ${S[P]} invoices, and the contra`, f.invoicedAt ? "done" : f.sentAt ? "waiting" : "next")}
      {step("Net paid", f.paidAt ? `${fmtDateTime(f.paidAt)}${f.paidBy ? ` · ${f.paidBy}` : ""}${f.paidNote ? ` · ${f.paidNote}` : ""}` : v.dueDate ? `due by ${fmtDate(v.dueDate)}` : "due the pay-by days after both approve", f.paidAt ? "done" : f.invoicedAt ? "waiting" : "next")}
      {f.late && <p className="text-sm font-semibold mt-2" style={{ color: "#F28B82" }} role="status">Late: the net was due by {fmtDate(v.dueDate)}.</p>}
      {f.invoicedAt && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs mt-2" style={muted}>
          {numbers(P).filter(([k]) => f.numbers[k]).map(([k, label]) => <div key={k} className="contents"><dt>{label}</dt><dd className="text-white">{f.numbers[k]}</dd></div>)}
        </dl>
      )}
      <div className="flex flex-wrap gap-2 mt-3">
        <button type="button" className={btn} style={quiet} disabled={pdfBusy} onClick={preview}>{pdfBusy ? "Making…" : draft ? "Preview statement" : "Statement PDF"}</button>
        {draft && v.me.approverFor.filter(c => c === "PSG" || c === P).map(c => {
          const a = v.approvals[c];
          if (a?.byId === v.me.id) return <button key={c} type="button" className={btn} style={quiet} disabled={busy} onClick={() => act(`/api/intercompany/months/${month}`, { method: "POST", body: JSON.stringify({ action: "unapprove", company: c }) })}>Take back my {S[c]} approval</button>;
          if (a) return null;
          return <button key={c} type="button" className={btn} style={primary} disabled={busy} onClick={async () => { if (await confirmDialog(`Approve ${monthName(month)} for ${S[c]}? Net: ${v.totals.owes ? `${S[v.totals.owes]} owes ${S[other(v.totals.owes, P)]} ${fmtMoney(v.totals.netDue)}` : "nothing to pay"}. Any change after this takes the approval off.`, { confirmLabel: `Approve for ${S[c]}` })) act(`/api/intercompany/months/${month}`, { method: "POST", body: JSON.stringify({ action: "approve", company: c }) }); }}>Approve for {S[c]}</button>;
        })}
        {v.status === "approved" && (v.canEdit || v.me.approverFor.length > 0) && (
          <button type="button" className={btn} style={primary} disabled={busy} onClick={() => act(`/api/intercompany/months/${month}`, { method: "POST", body: JSON.stringify({ action: "send" }) })}>Send to finance</button>
        )}
        {v.canEdit && (v.status === "sent" || v.status === "invoiced") && (
          <button type="button" className={btn} style={v.status === "sent" ? primary : quiet} disabled={busy} onClick={() => setInvoicing(true)}>{v.status === "sent" ? "Tick invoiced…" : "Change invoice numbers"}</button>
        )}
        {v.canEdit && v.status === "invoiced" && (
          <button type="button" className={btn} style={primary} disabled={busy} onClick={() => setPaying(true)}>{v.totals.owes ? "Tick net paid…" : "Tick settled…"}</button>
        )}
      </div>
      {draft && (v.approvals.PSG || v.approvals[P]) && <p className="text-xs mt-2" style={muted}>Any change to the month now takes the approval off, and it needs approving again.</p>}
      {!draft && <p className="text-xs mt-2" style={muted}>Approved by both companies on {fmtDateTime(v.approvedAt ?? v.draftedAt)}: it can&apos;t change now.</p>}
      {invoicing && <InvoicedForm v={v} month={month} busy={busy} act={act} onClose={() => setInvoicing(false)} />}
      {paying && <PaidForm v={v} month={month} busy={busy} act={act} onClose={() => setPaying(false)} />}
    </section>
  );
}

const numbers = (P: Partner): [keyof Numbers, string][] => [["psgSalesNo", "PSG sales invoice"], ["twsPurchaseNo", `${S[P]} purchase invoice`], ["twsSalesNo", `${S[P]} sales invoice`], ["psgPurchaseNo", "PSG purchase invoice"], ["contraRef", "Contra"]];

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-sm"><span className="block mb-1" style={muted}>{label}</span>{children}</label>;
}

type FormProps = { v: MonthView & { drafted: true }; month: string; busy: boolean; act: (url: string, init: RequestInit) => Promise<boolean>; onClose: () => void };

function InvoicedForm({ v, month, busy, act, onClose }: FormProps) {
  const psg = v.totals.psg.count > 0, tws = v.totals.tws.count > 0;
  const P = v.partner;
  const NUMBERS = numbers(P);
  const [n, setN] = useState<Record<string, string>>(() => Object.fromEntries(NUMBERS.map(([k]) => [k, v.finance.numbers[k] ?? ""])));
  const show = NUMBERS.filter(([k]) => (k === "psgSalesNo" || k === "twsPurchaseNo" ? psg : k === "contraRef" ? psg && tws : tws));
  const hint: Record<string, string> = {
    psgSalesNo: `PSG's Sage: sales invoice to ${S[P]}, ${fmtMoney(v.totals.psg.gross)}`, twsPurchaseNo: `${S[P]}'s Sage: the same, as a purchase invoice`,
    twsSalesNo: `${S[P]}'s Sage: sales invoice to PSG, ${fmtMoney(v.totals.tws.gross)}`, psgPurchaseNo: `PSG's Sage: the same, as a purchase invoice`,
    contraRef: "The contra that sets them against each other",
  };
  return (
    <Modal title={`Invoiced: ${monthName(month)}`} onClose={onClose}>
      <form className="space-y-3" onSubmit={async e => { e.preventDefault(); if (await act(`/api/finance/intercompany/months/${month}`, { method: "POST", body: JSON.stringify({ action: "invoiced", ...n }) })) onClose(); }}>
        <p className="text-sm" style={muted}>The numbers of what you raised in each company&apos;s Sage.</p>
        {show.map(([k, label]) => (
          <Field key={k} label={`${label} (${hint[k]})`}>
            <input className={inp} style={inpStyle} value={n[k]} maxLength={60} required onChange={e => setN({ ...n, [k]: e.target.value })} />
          </Field>
        ))}
        <div className="flex justify-end gap-2">
          <button type="button" className={btn} style={quiet} onClick={onClose}>Cancel</button>
          <button type="submit" className={btn} style={primary} disabled={busy}>Save</button>
        </div>
      </form>
    </Modal>
  );
}

function PaidForm({ v, month, busy, act, onClose }: FormProps) {
  const [note, setNote] = useState("");
  const t = v.totals;
  return (
    <Modal title={t.owes ? `Net paid: ${monthName(month)}` : `Settled: ${monthName(month)}`} onClose={onClose}>
      <form className="space-y-3" onSubmit={async e => { e.preventDefault(); if (await act(`/api/finance/intercompany/months/${month}`, { method: "POST", body: JSON.stringify({ action: "paid", note }) })) onClose(); }}>
        <p className="text-sm text-white">{t.owes ? `${FULL[t.owes]} paid ${FULL[other(t.owes, v.partner)]} ${fmtMoney(t.netDue)}.` : "The two invoices cancel out: nothing moves."}</p>
        <Field label="Note (optional), for example the bank reference">
          <input className={inp} style={inpStyle} value={note} maxLength={60} onChange={e => setNote(e.target.value)} />
        </Field>
        <p className="text-xs" style={muted}>This closes the finance task and the month.</p>
        <div className="flex justify-end gap-2">
          <button type="button" className={btn} style={quiet} onClick={onClose}>Cancel</button>
          <button type="submit" className={btn} style={primary} disabled={busy}>{t.owes ? "Net paid" : "Settled"}</button>
        </div>
      </form>
    </Modal>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-lg border px-4 py-3" style={card}>
      <span className="text-xs uppercase tracking-wider" style={muted}>{label}</span>
      <strong className="block text-2xl text-white mt-1">{value}</strong>
      <span className="text-xs" style={muted}>{sub}</span>
    </div>
  );
}
function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex justify-between gap-3 border-t py-2 text-sm" style={bd}><span style={muted}>{k}</span><strong className="text-right text-white">{v}</strong></div>;
}

function L({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-xs" style={muted}><span className="block mb-1">{label}</span>{children}</label>;
}

function OneOffForm({ month, partner, onClose, onSaved }: { month: string; partner: Partner; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ from: "PSG", name: "", amount: "", vatRate: "20", note: "", salesNominal: "", purchaseNominal: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF(x => ({ ...x, [k]: e.target.value }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await fetch(`/api/finance/intercompany/months/${month}/lines`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, vatRate: Number(f.vatRate), partner }) });
    setBusy(false);
    if (!r.ok) setErr(await errOf(r)); else onSaved();
  };
  return (
    <Modal title={`One-off charge: ${monthName(month)}`} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <L label="What it's for"><input className={inp} style={inpStyle} value={f.name} onChange={set("name")} required maxLength={120} /></L>
        <div className="grid grid-cols-2 gap-2">
          <L label="Charged by"><select className={inp} style={inpStyle} value={f.from} onChange={set("from")}><option value="PSG">PSG charges {S[partner]}</option><option value={partner}>{S[partner]} charges PSG</option></select></L>
          <L label="Amount, before VAT (£)"><input className={inp} style={inpStyle} inputMode="decimal" value={f.amount} onChange={set("amount")} required /></L>
        </div>
        <L label="Note (why it's charged)"><textarea className={inp} style={inpStyle} rows={2} value={f.note} onChange={set("note")} required maxLength={500} /></L>
        <div className="grid grid-cols-3 gap-2">
          <L label="VAT"><select className={inp} style={inpStyle} value={f.vatRate} onChange={set("vatRate")}><option value="20">20%</option><option value="5">5%</option><option value="0">0%</option></select></L>
          <L label="Sales code"><input className={inp} style={inpStyle} inputMode="numeric" value={f.salesNominal} onChange={set("salesNominal")} /></L>
          <L label="Purchase code"><input className={inp} style={inpStyle} inputMode="numeric" value={f.purchaseNominal} onChange={set("purchaseNominal")} /></L>
        </div>
        {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={btn} style={quiet} onClick={onClose}>Cancel</button>
          <button type="submit" className={btn} style={primary} disabled={busy}>{busy ? "Adding…" : "Add"}</button>
        </div>
      </form>
    </Modal>
  );
}

/** Which pair of companies is shown: PSG ↔ TWS or PSG ↔ Ticketnest Ltd (Apps development stage 7). */
export function PairSwitch({ partner, setPartner }: { partner: Partner; setPartner: (p: Partner) => void }) {
  return (
    <div role="tablist" aria-label="Which companies" className="inline-flex rounded-lg border p-0.5 gap-0.5" style={{ borderColor: "var(--psg-card-border)" }}>
      {(["TWS", "TKN"] as Partner[]).map(p => (
        <button key={p} type="button" role="tab" aria-selected={partner === p} onClick={() => setPartner(p)} className="px-4 py-1.5 rounded-md text-sm font-medium" style={{ backgroundColor: partner === p ? "var(--psg-blue)" : "transparent", color: partner === p ? "#fff" : "var(--psg-muted)" }}>PSG ↔ {CO_SHORT[p]}</button>
      ))}
    </div>
  );
}
