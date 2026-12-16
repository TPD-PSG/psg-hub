"use client";
// Emailed invoices (5 Dec 2026): invoices sent to finance@, project.invoices@ and workshop.invoices@
// wait here. Open one, check what was read against the PDF, choose where it goes (overheads, a
// workshop PO, a job's costs or a show budget) and file it, or set it aside. Finance only.
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { confirmDialog } from "@/components/Dialogs";
import { fmtDate, fmtMoney } from "@/lib/format";
import { londonToday } from "@/lib/today";
import InvoiceMatcher from "@/components/InvoiceMatcher";
import NominalSelect from "@/components/NominalSelect";
import { FILE_AS_LABEL, type FileAs, type MailboxKey, type PoPick, type PoOption } from "@/lib/invoiceInbox";
import { COST_CATEGORIES } from "@/lib/jobCosting";
import type { Booking } from "@/lib/emailedInvoices";
import EmailedSupplier, { type SupplierChoice } from "./EmailedSupplier";

type Inv = {
  id: number; mailbox: MailboxKey; subject: string | null; fromAddress: string | null; fromName: string | null; receivedAt: string; name: string; mime: string;
  supplier: string | null; invoiceNumber: string | null; poNumber: string | null; issueDate: string | null; dueDate: string | null;
  net: number | null; vat: number | null; gross: number | null; summary: string | null; readError: string | null;
  status: "waiting" | "filed" | "set_aside"; filedAs: FileAs | null; filedNote: string | null; setAsideReason: string | null; doneAt: string | null; doneBy: string | null;
};
type Box = { key: MailboxKey; label: string; on: boolean; waiting: number };
type CrewOpt = { id: number; name: string; email: string | null };
type Detail = {
  invoice: Inv; suggestedAs: FileAs; suggestedJobId: number | null; supplierNominal?: string | null; supplierTwsNominal?: string | null; suggestedPos: PoPick[]; pos: PoOption[]; jobs: { id: number; number: string; title: string }[]; lines?: { id: number; label: string }[];
  crew: CrewOpt | null; bookings: Booking[]; crewList: CrewOpt[];
  expenses: InvExpenses | null;
};
// Freelancer invoices (11 Dec 2026): the expense lines read from it
type InvExpenseLine = { kind: "train" | "mileage" | "other"; description: string; date: string | null; miles: number | null; amount: number | null; pay: number | null; differs: number | null; addedId?: number | null };
type InvExpenses = { read: boolean; canRead: boolean; mileRate: number; lines: InvExpenseLine[] };
// Which choices each mailbox offers, most likely first
const CHOICES: Record<MailboxKey, FileAs[]> = { finance: ["overhead", "po", "job", "budget", "split"], project: ["budget", "job", "freelancer", "po", "overhead", "split"], workshop: ["po", "job", "overhead", "budget", "split"] };
// Split it (16 Dec 2026, Toby): one invoice across several of these, each with its share of the net
type SplitKind = "job" | "po" | "budget" | "overhead";
type SplitRow = { kind: SplitKind; ref: string; net: string; category: string };
const SPLIT_KINDS: [SplitKind, string][] = [["job", "Job costs"], ["po", "Purchase order"], ["budget", "Show budget"], ["overhead", "Company overhead"]];
const newRow = (): SplitRow => ({ kind: "job", ref: "", net: "", category: "Materials" });
type Fields = { supplier: string; invoiceNumber: string; poNumber: string; issueDate: string; dueDate: string; net: string; vat: string; gross: string; summary: string };

const inp = "w-full rounded px-2.5 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");
const money = (n: number | null) => (n == null ? "—" : fmtMoney(n));
const toFields = (i: Inv): Fields => ({
  supplier: i.supplier ?? "", invoiceNumber: i.invoiceNumber ?? "", poNumber: i.poNumber ?? "", issueDate: i.issueDate ?? "", dueDate: i.dueDate ?? "",
  net: i.net != null ? String(i.net) : "", vat: i.vat != null ? String(i.vat) : "", gross: i.gross != null ? String(i.gross) : "", summary: i.summary ?? "",
});
const BOX_SHORT: Record<MailboxKey, string> = { finance: "Overheads", project: "Projects", workshop: "Workshop" };

type SortKey = "in-old" | "in-new" | "issue-new" | "issue-old" | "due-soon" | "from" | "gross-high" | "gross-low";
// a blank date or amount goes to the bottom whichever way round
const cmpStr = (a: string | null | undefined, b: string | null | undefined, dir: 1 | -1) => (!a && !b ? 0 : !a ? 1 : !b ? -1 : a < b ? -dir : a > b ? dir : 0);
const cmpNum = (a: number | null, b: number | null, dir: 1 | -1) => (a == null && b == null ? 0 : a == null ? 1 : b == null ? -1 : (a - b) * dir);
const SORTS: Record<SortKey, { label: (done: boolean) => string; by: (x: Inv, y: Inv, at: (i: Inv) => string) => number }> = {
  "in-old": { label: d => (d ? "Done: oldest first" : "Came in: oldest first"), by: (x, y, at) => cmpStr(at(x), at(y), 1) },
  "in-new": { label: d => (d ? "Done: newest first" : "Came in: newest first"), by: (x, y, at) => cmpStr(at(x), at(y), -1) },
  "issue-new": { label: () => "Invoice date: newest first", by: (x, y) => cmpStr(x.issueDate, y.issueDate, -1) },
  "issue-old": { label: () => "Invoice date: oldest first", by: (x, y) => cmpStr(x.issueDate, y.issueDate, 1) },
  "due-soon": { label: () => "Due date: soonest first", by: (x, y) => cmpStr(x.dueDate, y.dueDate, 1) },
  from: { label: () => "Who it's from: A to Z", by: (x, y) => (x.supplier ?? x.fromName ?? x.fromAddress ?? "~").localeCompare(y.supplier ?? y.fromName ?? y.fromAddress ?? "~", "en-GB", { sensitivity: "base" }) },
  "gross-high": { label: () => "Amount: highest first", by: (x, y) => cmpNum(x.gross, y.gross, -1) },
  "gross-low": { label: () => "Amount: lowest first", by: (x, y) => cmpNum(x.gross, y.gross, 1) },
};

export default function EmailedInvoicesTab({ onFiled }: { onFiled?: () => void }) {
  const [view, setView] = useState<"waiting" | "done">("waiting");
  const [list, setList] = useState<Inv[] | null>(null);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [only, setOnly] = useState<MailboxKey | "all">("all");
  const [openId, setOpenId] = useState<number | null>(null);
  // bring the opened row into view; stable, so it only runs when a row opens
  const scrollTo = useCallback((el: HTMLTableRowElement | null) => el?.scrollIntoView({ block: "nearest", behavior: "smooth" }), []);
  const [error, setError] = useState("");
  // Check now and Upload invoice (10 Dec 2026)
  const [lastCheck, setLastCheck] = useState<{ at: string; ok: boolean; summary: string | null } | null>(null);
  const [checking, setChecking] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [upBox, setUpBox] = useState<MailboxKey>("finance");
  const [note, setNote] = useState("");
  // Search (11 Dec 2026): on the server, so it finds older filed invoices too
  const [q, setQ] = useState("");
  const [qNow, setQNow] = useState("");
  useEffect(() => { const t = setTimeout(() => setQNow(q.trim()), 250); return () => clearTimeout(t); }, [q]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/emailed-invoices?status=${view}${qNow ? `&q=${encodeURIComponent(qNow)}` : ""}`);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setError(j.error ?? "Couldn't load the emailed invoices"); return; }
      setList(j.invoices); setBoxes(j.mailboxes); setLastCheck(j.lastCheck ?? null); setError("");
    } catch { setError("Couldn't reach the Hub. Check your connection and try again."); }
  }, [view, qNow]);
  useEffect(() => { void load(); }, [load]); // eslint-disable-line react-hooks/set-state-in-effect -- loads the list for the view chosen

  // Which order (16 Dec 2026, Toby): oldest or newest first by when it came in (or was done), by the
  // invoice's own date or due date, by who it's from, or by amount
  // Check by hand and Overdue (16 Dec 2026, Toby): waiting ones the Hub couldn't read properly, or past their due date
  const [flag, setFlag] = useState<"all" | "check" | "overdue">("all");
  const today = londonToday();
  const isOverdue = useCallback((i: Inv) => !!i.dueDate && i.dueDate.slice(0, 10) < today, [today]);
  const inBox = (list ?? []).filter(i => only === "all" || i.mailbox === only);
  const nCheck = inBox.filter(i => i.readError).length;
  const nOverdue = inBox.filter(isOverdue).length;
  const [sortPick, setSort] = useState<SortKey | null>(null);
  const sort: SortKey = sortPick ?? (view === "done" ? "in-new" : "in-old"); // as before until one's picked
  const shown = useMemo(() => {
    const rows = (list ?? []).filter(i => (only === "all" || i.mailbox === only) && (view !== "waiting" || flag === "all" || (flag === "check" ? !!i.readError : isOverdue(i))));
    const at = (i: Inv) => (view === "waiting" ? i.receivedAt : i.doneAt ?? i.receivedAt);
    const by = SORTS[sort].by;
    return [...rows].sort((x, y) => by(x, y, at) || y.id - x.id);
  }, [list, only, sort, view, flag, isOverdue]);
  const anyOn = boxes.some(b => b.on);
  const done = () => { setOpenId(null); void load(); onFiled?.(); };
  // Set several aside at once (6 Dec 2026): statements, junk, duplicates. Only what's showing counts.
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [reason, setReason] = useState("");
  const [asideBusy, setAsideBusy] = useState(false);
  const picked = view === "waiting" ? shown.filter(i => ticked.has(i.id)).map(i => i.id) : [];
  const tick = (id: number) => setTicked(t => { const n = new Set(t); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  async function setAsideAll() {
    setAsideBusy(true); setError("");
    const r = await fetch("/api/emailed-invoices/bulk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: picked, reason }) });
    const j = await r.json().catch(() => ({}));
    setAsideBusy(false);
    if (!r.ok) { setError(j.error ?? "That didn't work"); return; }
    setTicked(new Set()); setReason(""); done();
  }

  async function checkNow() {
    setChecking(true); setError(""); setNote("");
    try {
      const r = await fetch("/api/invoice-import", { method: "POST" });
      const j = await r.json().catch(() => ({}));
      if (j.off) setNote("No invoice mailbox is switched on yet, so there's nothing to check.");
      else if (!r.ok) setError(j.error ?? j.summary ?? "Couldn't check the mailboxes");
      else setNote(j.busy ? j.summary : `Checked: ${j.summary || "nothing new"}`);
      await load();
    } catch { setError("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setChecking(false); }
  }
  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true); setError(""); setNote("");
    const fd = new FormData();
    fd.append("mailbox", upBox);
    for (const f of Array.from(files)) fd.append("file", f);
    try {
      const r = await fetch("/api/emailed-invoices/upload", { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setError(j.error ?? "Couldn't upload it");
      else setNote(`${j.ids.length === 1 ? "1 invoice" : `${j.ids.length} invoices`} added and read: ${j.ids.length === 1 ? "it's" : "they're"} in the list below to check.`);
      if (view !== "waiting") setView("waiting"); else await load();
      if (j.ids?.length === 1) setOpenId(j.ids[0]);
    } catch { setError("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setUploading(false); }
  }
  const clock = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button type="button" onClick={() => void checkNow()} disabled={checking || uploading} className="px-3 py-1.5 rounded border text-white hover:bg-white/5 disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)" }}>{checking ? "Checking the mailboxes…" : "Check for new invoices now"}</button>
        <span style={muted}>{lastCheck ? `Last checked ${clock(lastCheck.at)}${lastCheck.ok ? "" : " (it failed)"} · checks every 15 minutes` : "Checks every 15 minutes"}</span>
        <span className="flex-1" />
        <label className="flex items-center gap-1" style={muted}>Upload to
          <select value={upBox} onChange={e => setUpBox(e.target.value as MailboxKey)} disabled={uploading} className="rounded px-2 py-1 text-xs text-white border" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }}>
            {(boxes.length ? boxes : [{ key: "finance" as MailboxKey, label: "Overheads" }]).map(b => <option key={b.key} value={b.key}>{BOX_SHORT[b.key]}</option>)}
          </select></label>
        <label className={`px-3 py-1.5 rounded text-white font-medium ${uploading ? "opacity-50" : "cursor-pointer hover:opacity-90"}`} style={{ backgroundColor: "var(--psg-blue)" }}>
          {uploading ? "Reading…" : "Upload invoice"}
          <input type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp" className="sr-only" disabled={uploading} onChange={e => { const fl = e.target.files; void upload(fl).then(() => { e.target.value = ""; }); }} />
        </label>
      </div>
      {note && <p className="text-xs" style={muted} role="status">{note}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Which invoices" className="flex rounded-lg border overflow-hidden" style={{ borderColor: "var(--psg-card-border)" }}>
          {(["waiting", "done"] as const).map(v => (
            <button key={v} role="tab" aria-selected={view === v} onClick={() => { setView(v); setOpenId(null); setList(null); }} className="px-3 py-1.5 text-sm"
              style={{ backgroundColor: view === v ? "rgba(255,255,255,0.1)" : "transparent", color: view === v ? "#fff" : "var(--psg-muted)" }}>
              {v === "waiting" ? "Waiting to check" : "Filed or set aside"}
            </button>
          ))}
        </div>
        <div className="flex gap-1 flex-wrap" role="group" aria-label="Mailbox">
          <button onClick={() => setOnly("all")} aria-pressed={only === "all"} className="px-3 py-1 rounded text-xs" style={{ backgroundColor: only === "all" ? "rgba(255,255,255,0.1)" : "transparent", color: only === "all" ? "#fff" : "var(--psg-muted)" }}>All</button>
          {boxes.map(b => (
            <button key={b.key} onClick={() => setOnly(b.key)} aria-pressed={only === b.key} title={b.label} className="px-3 py-1 rounded text-xs"
              style={{ backgroundColor: only === b.key ? "rgba(255,255,255,0.1)" : "transparent", color: only === b.key ? "#fff" : "var(--psg-muted)" }}>
              {BOX_SHORT[b.key]}{view === "waiting" && b.waiting ? ` (${b.waiting})` : ""}
            </button>
          ))}
        </div>
        {view === "waiting" && (
          <div className="flex gap-1 flex-wrap" role="group" aria-label="Show only">
            {([["all", "All"], ["check", `Check by hand (${nCheck})`], ["overdue", `Overdue (${nOverdue})`]] as const).map(([k, l]) => (
              <button key={k} onClick={() => setFlag(k)} aria-pressed={flag === k} className="px-3 py-1 rounded text-xs"
                style={{ backgroundColor: flag === k ? "rgba(255,255,255,0.1)" : "transparent", color: flag === k ? "#fff" : k === "check" && nCheck ? "#fbbf24" : k === "overdue" && nOverdue ? "#f87171" : "var(--psg-muted)" }}>{l}</button>
            ))}
          </div>
        )}
        <label className="flex items-center gap-1 text-xs" style={muted}>Order
          <select value={sort} onChange={e => setSort(e.target.value as SortKey)} className="rounded px-2 py-1 text-xs text-white border" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }}>
            {(Object.keys(SORTS) as SortKey[]).map(k => <option key={k} value={k}>{SORTS[k].label(view === "done")}</option>)}
          </select></label>
        <label className="ml-auto w-full sm:w-72"><span className="sr-only">Search emailed invoices</span>
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search who from, invoice no., PO, amount…" className="w-full rounded px-2.5 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }} />
        </label>
      </div>

      {!anyOn && boxes.length > 0 && (
        <p className="text-xs rounded-lg border p-3" style={{ ...card, ...muted }}>
          No invoice mailbox is switched on yet. Once an address is set for finance@, project.invoices@ or workshop.invoices@, the Hub reads them every 15 minutes and the invoices appear here.
        </p>
      )}
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {!list && !error && <p className="text-sm" style={muted}>Loading…</p>}
      {list && !shown.length && <p className="text-sm" style={muted}>{view === "waiting" && flag !== "all" ? (flag === "check" ? "Nothing waiting needs checking by hand." : "Nothing waiting is past its due date.") : qNow ? `Nothing ${view === "waiting" ? "waiting" : "filed or set aside"} matches "${qNow}".` : view === "waiting" ? "Nothing waiting. Invoices emailed in arrive here within the hour." : "Nothing filed from email yet."}</p>}

      {picked.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm" style={{ backgroundColor: "rgba(91,141,239,0.08)", borderColor: "var(--psg-card-border)" }} role="region" aria-label="Ticked emailed invoices">
          <span className="font-medium text-white">{picked.length} ticked</span>
          <button type="button" onClick={() => setTicked(new Set())} className="text-xs text-blue-400">Clear</button>
          <label className="sr-only" htmlFor="aside-reason">Why they&apos;re being set aside</label>
          <input id="aside-reason" value={reason} onChange={e => setReason(e.target.value)} placeholder="Why, e.g. statements, not invoices" className="flex-1 min-w-[200px] rounded px-2 py-1 text-sm text-white border" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }} />
          <button type="button" disabled={asideBusy || !reason.trim()} onClick={setAsideAll} className="px-2.5 py-1 rounded text-xs font-medium border disabled:opacity-50" style={{ borderColor: "#fbbf24", color: "#fbbf24" }}>Set aside</button>
        </div>
      )}

      {shown.length > 0 && (
        <div className="rounded-lg border overflow-x-auto" style={card}>
          <table className="w-full text-sm sm:min-w-[720px]">{/* fits a phone: the opened invoice's form was off the edge (16 Dec 2026, help desk #7) */}
            <thead>
              <tr className="text-left text-xs" style={muted}>
                {view === "waiting" && <th className="pl-3 py-2 w-8"><input type="checkbox" aria-label="Tick all showing" checked={shown.length > 0 && shown.every(i => ticked.has(i.id))} onChange={e => setTicked(e.target.checked ? new Set(shown.map(i => i.id)) : new Set())} /></th>}
                <th className="hidden sm:table-cell px-3 py-2 font-medium">{view === "waiting" ? "Received" : "Done"}</th>
                <th className="px-3 py-2 font-medium">From</th>
                <th className="px-3 py-2 font-medium">Invoice</th>
                <th className="px-3 py-2 font-medium text-right">Gross</th>
                <th className="hidden sm:table-cell px-3 py-2 font-medium">{view === "waiting" ? "Mailbox" : "Went to"}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(i => (
                <Fragment key={i.id}>
                <tr ref={openId === i.id ? scrollTo : undefined} className="border-t cursor-pointer hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", backgroundColor: openId === i.id ? "rgba(91,141,239,0.1)" : undefined }}
                  onClick={() => setOpenId(openId === i.id ? null : i.id)}>
                  {view === "waiting" && <td className="pl-3 py-2" onClick={e => e.stopPropagation()}><input type="checkbox" aria-label={`Tick ${i.supplier ?? i.fromName ?? "invoice"} ${i.invoiceNumber ?? ""}`} checked={ticked.has(i.id)} onChange={() => tick(i.id)} /></td>}
                  <td className="hidden sm:table-cell px-3 py-2 whitespace-nowrap" style={muted}>{day(view === "waiting" ? i.receivedAt : i.doneAt)}</td>
                  <td className="px-3 py-2"><button type="button" className="text-left text-white hover:underline" aria-expanded={openId === i.id}>{i.supplier ?? i.fromName ?? i.fromAddress ?? "Unknown"}</button>
                    {i.readError && view === "waiting" && <span className="block text-xs" style={{ color: "#fbbf24" }}>Check by hand</span>}</td>
                  <td className="px-3 py-2"><span className="text-white">{i.invoiceNumber ?? "—"}</span>{i.poNumber && <span className="text-xs" style={muted}> · {i.poNumber}</span>}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-white">{money(i.gross)}</td>
                  <td className="hidden sm:table-cell px-3 py-2 text-xs" style={muted}>{view === "waiting" ? BOX_SHORT[i.mailbox] : i.status === "set_aside" ? `Set aside: ${i.setAsideReason}` : i.filedNote}{view === "done" && i.doneBy ? ` · ${i.doneBy}` : ""}</td>
                </tr>
                {/* its details open just below it (7 Dec 2026) */}
                {openId === i.id && (
                  <tr style={{ backgroundColor: "rgba(91,141,239,0.04)" }}><td colSpan={view === "waiting" ? 6 : 5} className="px-2 sm:px-3 pb-3 pt-1"><InvoicePanel key={i.id} id={i.id} onClose={() => setOpenId(null)} onDone={done} /></td></tr>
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

function InvoicePanel({ id, onClose, onDone }: { id: number; onClose: () => void; onDone: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [f, setF] = useState<Fields | null>(null);
  const [dirty, setDirty] = useState(false);
  const [as, setAs] = useState<FileAs>("overhead");
  const [poId, setPoId] = useState<number | null>(null);
  const [jobId, setJobId] = useState<number | null>(null);
  const [poSearch, setPoSearch] = useState("");
  const [matchFile, setMatchFile] = useState<File | null>(null);
  const [category, setCategory] = useState("Materials");
  const [parts, setParts] = useState<SplitRow[]>(() => [newRow(), newRow()]);
  const setPart = (i: number, p: Partial<SplitRow>) => setParts(l => l.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const [nominalCode, setNominalCode] = useState<string | null>(null);
  const [crewId, setCrewId] = useState<number | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [bookingKey, setBookingKey] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [aside, setAside] = useState<string | null>(null);
  const [supplierChoice, setSupplierChoice] = useState<SupplierChoice>({}); // 10 Dec 2026: who it's from in the register
  // Which of our companies it's for (10 Dec 2026): has to be chosen before filing
  const [entities, setEntities] = useState<{ id: number; name: string; sageBook?: string }[]>([]);
  const [entityId, setEntityId] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/entities").then(r => (r.ok ? r.json() : [])).then((l: { id: number; name: string; archived?: boolean; sageBook?: string }[]) => { if (live && Array.isArray(l)) setEntities(l.filter(e => !e.archived)); }).catch(() => {});
    return () => { live = false; };
  }, []);
  // The file is shown from memory: the Hub's pages can't be framed, even by the Hub
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null, live = true;
    fetch(`/api/emailed-invoices/${id}/file`).then(r => (r.ok ? r.blob() : null)).then(b => {
      if (!b || !live) return;
      url = URL.createObjectURL(b); setFileUrl(url);
    }).catch(() => {});
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [id]);

  useEffect(() => {
    let live = true;
    fetch(`/api/emailed-invoices/${id}`).then(r => r.json().then(j => ({ ok: r.ok, j }))).then(({ ok, j }) => {
      if (!live) return;
      if (!ok) { setError(j.error ?? "Couldn't open it"); return; }
      setD(j); setF(toFields(j.invoice)); setAs(j.suggestedAs);
      setPoId(j.suggestedPos[0]?.id ?? null); setJobId(j.suggestedJobId); setNominalCode(j.supplierNominal ?? null);
      setCrewId(j.crew?.id ?? null); setBookings(j.bookings); setBookingKey(j.bookings.length === 1 ? j.bookings[0].key : null);
      if (j.crew) setCategory("Subcontract");
    }).catch(() => live && setError("Couldn't reach the Hub."));
    return () => { live = false; };
  }, [id]);

  const inv = d?.invoice;
  const waiting = inv?.status === "waiting";
  const set = (p: Partial<Fields>) => { setF(x => (x ? { ...x, ...p } : x)); setDirty(true); };
  const poList = useMemo(() => {
    const w = poSearch.toLowerCase().split(/\s+/).filter(Boolean);
    const sugg = new Set((d?.suggestedPos ?? []).map(p => p.id));
    return (d?.pos ?? []).filter(p => !sugg.has(p.id) && (!w.length || w.every(x => `${p.number} ${p.supplier ?? ""} ${p.jobLabel ?? ""} ${p.forLabel ?? ""}`.toLowerCase().includes(x)))).slice(0, 50);
  }, [d, poSearch]);
  const booking = bookings.find(x => x.key === bookingKey) ?? null;
  // Split it: what's shared out so far against the invoice's net
  const money = (v: string) => { const n = Number(v.replace(/[£,\s]/g, "")); return v.trim() && Number.isFinite(n) ? Math.round(n * 100) / 100 : null; };
  const invNet = f ? money(f.net) ?? (money(f.gross) != null ? Math.round(((money(f.gross) ?? 0) - (money(f.vat) ?? 0)) * 100) / 100 : null) : null;
  const shared = Math.round(parts.reduce((a, x) => a + (money(x.net) ?? 0), 0) * 100) / 100;
  const splitLeft = invNet != null ? Math.round((invNet - shared) * 100) / 100 : null;
  const splitReady = parts.length >= 2 && parts.every(x => money(x.net) && (x.kind === "overhead" || x.ref)) && splitLeft === 0;
  // Expense lines read from the invoice that aren't claims yet: they're part of what the invoice should come to
  const readExp = (d?.expenses?.lines ?? []).filter(l => !l.addedId).reduce((a, l) => a + (l.pay ?? 0), 0);
  async function pickCrew(id: number | null) {
    setCrewId(id); setBookings([]); setBookingKey(null);
    if (!id) return;
    const r = await fetch(`/api/emailed-invoices/crew-bookings?crewId=${id}&invoiceId=${d?.invoice.id ?? ""}`).catch(() => null);
    const j = r?.ok ? await r.json() : null;
    if (j) { setBookings(j.bookings); setBookingKey(j.bookings.length === 1 ? j.bookings[0].key : null); }
  }
  const chosenPo = d?.pos.find(p => p.id === poId) ?? d?.suggestedPos.find(p => p.id === poId) ?? null;

  async function save(): Promise<boolean> {
    if (!dirty || !f) return true;
    const res = await fetch(`/api/emailed-invoices/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { setError(j.error ?? "Couldn't save the details"); return false; }
    setD(x => (x ? { ...x, invoice: j.invoice } : x)); setDirty(false);
    return true;
  }
  async function fileIt(extra: Record<string, unknown> = {}, confirmDuplicate = false): Promise<void> {
    setBusy("filing"); setError("");
    try {
      if (!(await save())) return;
      const res = await fetch(`/api/emailed-invoices/${id}/file-it`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ as, purchaseOrderId: poId, jobId, category,
        ...(as === "split" ? { parts: parts.map(x => ({ kind: x.kind, net: money(x.net), category: x.category, ...(x.kind === "job" ? { jobId: Number(x.ref) } : x.kind === "po" ? { purchaseOrderId: Number(x.ref) } : x.kind === "budget" ? { lineId: Number(x.ref) } : {}) })) } : {}), crewId, booking: bookingKey, nominalCode, ...(as === "freelancer" ? {} : supplierChoice), entityId, ...extra, confirmDuplicate }) });
      const j = await res.json().catch(() => ({}));
      if (res.status === 409 && j.duplicate) {
        setBusy("");
        if (await confirmDialog(j.error, { confirmLabel: "File it again" })) return fileIt(extra, true);
        return;
      }
      if (!res.ok) { setError(j.error ?? "Couldn't file it"); return; }
      onDone();
    } catch { setError("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(""); }
  }
  // Show budget: hand the file to the budget matcher (it reads it against the shows and files it)
  async function startMatch() {
    setBusy("loading"); setError("");
    try {
      if (!(await save())) return;
      const res = await fetch(`/api/emailed-invoices/${id}/file`);
      if (!res.ok) { setError("Couldn't load the invoice file"); return; }
      const blob = await res.blob();
      setMatchFile(new File([blob], inv!.name, { type: inv!.mime }));
    } catch { setError("Couldn't reach the Hub."); }
    finally { setBusy(""); }
  }
  async function setAsideNow() {
    if (!aside?.trim()) { setError("Say why it's being set aside"); return; }
    const res = await fetch(`/api/emailed-invoices/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "set_aside", reason: aside }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { setError(j.error ?? "Couldn't set it aside"); return; }
    onDone();
  }
  async function putBack() {
    const res = await fetch(`/api/emailed-invoices/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "back" }) });
    if (res.ok) onDone(); else setError((await res.json().catch(() => ({}))).error ?? "Couldn't put it back");
  }

  const field = (k: keyof Fields, label: string, type = "text") => (
    <label className="block"><span className="block text-xs mb-1" style={muted}>{label}</span>
      <input type={type} inputMode={["net", "vat", "gross"].includes(k) ? "decimal" : undefined} className={inp} style={inpStyle} value={f?.[k] ?? ""} disabled={!waiting} onChange={e => set({ [k]: e.target.value } as Partial<Fields>)} /></label>
  );

  return (
    <section className="rounded-lg border p-4 space-y-4" style={card} aria-label="Emailed invoice">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <h2 className="text-white font-semibold">{inv?.supplier ?? inv?.fromName ?? "Invoice"}{inv?.invoiceNumber ? ` · ${inv.invoiceNumber}` : ""}</h2>
          {inv && <p className="text-xs" style={muted}>From {inv.fromName ? `${inv.fromName} ` : ""}{inv.fromAddress ? `<${inv.fromAddress}>` : ""} · {day(inv.receivedAt)}{inv.subject ? ` · “${inv.subject}”` : ""}</p>}
        </div>
        <button type="button" onClick={onClose} className="text-xs px-3 py-1.5 rounded border hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", ...muted }}>Close</button>
      </div>
      {!d && !error && <p className="text-sm" style={muted}>Loading…</p>}
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {inv && f && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-2">
            {!fileUrl ? <p className="text-sm" style={muted}>Loading the invoice…</p>
              : inv.mime === "application/pdf"
                ? <iframe title={`Invoice ${inv.name}`} src={fileUrl} className="w-full rounded border" style={{ height: 560, borderColor: "var(--psg-card-border)", background: "#fff" }} />
                // eslint-disable-next-line @next/next/no-img-element -- a stored photo, shown from memory
                : <img src={fileUrl} alt={`Invoice ${inv.name}`} className="w-full rounded border" style={{ borderColor: "var(--psg-card-border)" }} />}
            <a href={`/api/emailed-invoices/${id}/file`} target="_blank" rel="noopener" className="text-xs text-blue-400">Open {inv.name} in a new tab</a>
          </div>
          <div className="min-w-0 space-y-4">
            {inv.readError && waiting && <p className="text-xs rounded p-2" style={{ background: "rgba(251,191,36,0.1)", color: "#fbbf24" }}>{inv.readError}</p>}
            <div className="grid gap-2 grid-cols-2">
              <div className="col-span-2">{field("supplier", "Supplier")}</div>
              {waiting && as !== "freelancer" && <div className="col-span-2"><EmailedSupplier invoiceId={id} disabled={!!busy} onChange={setSupplierChoice} /></div>}
              {field("invoiceNumber", "Invoice number")}
              {field("poNumber", "Our PO number")}
              {field("issueDate", "Invoice date", "date")}
              {field("dueDate", "Due", "date")}
              {field("net", "Net £")}
              {field("vat", "VAT £")}
              {field("gross", "Gross £")}
              <div className="col-span-2">{field("summary", "What for")}</div>
            </div>

            {!waiting && (
              <div className="space-y-2 text-sm">
                <p className="text-white">{inv.status === "filed" ? `Filed: ${inv.filedNote}` : `Set aside: ${inv.setAsideReason}`}</p>
                <p className="text-xs" style={muted}>{inv.doneBy ? `By ${inv.doneBy}, ` : ""}{day(inv.doneAt)}</p>
                {inv.status === "set_aside" && <button type="button" onClick={putBack} className="text-xs px-3 py-1.5 rounded border hover:bg-white/5 text-white" style={{ borderColor: "var(--psg-card-border)" }}>Put it back on the waiting list</button>}
              </div>
            )}

            {waiting && !matchFile && (
              <div className="space-y-3">
                <label className="block">
                  <span className="block text-xs mb-1" style={muted}>Which company is it for? <span style={{ color: "#f87171" }}>*</span></span>
                  <select className={inp} style={{ ...inpStyle, ...(entityId ? {} : { borderColor: "#fbbf24" }) }} value={entityId ?? ""} aria-required="true" onChange={e => {
                    const id = e.target.value ? Number(e.target.value) : null;
                    // TWS is its own Sage company (13 Dec 2026): the supplier's code follows the company picked
                    const tws = entities.find(x => x.id === id)?.sageBook === "tws";
                    const was = (tws ? d?.supplierNominal : d?.supplierTwsNominal) ?? null;
                    if (d && nominalCode === was) setNominalCode((tws ? d.supplierTwsNominal : d.supplierNominal) ?? null);
                    setEntityId(id);
                  }}>
                    <option value="">Choose the company…</option>
                    {entities.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                  </select>
                  {!entityId && <span className="block text-xs mt-1" style={{ color: "#fbbf24" }}>Choose this before filing: check who the invoice is made out to.</span>}
                </label>
                <fieldset className="space-y-1.5">
                  <legend className="text-xs mb-1" style={muted}>File it as</legend>
                  <div className="flex flex-wrap gap-1.5">
                    {CHOICES[inv.mailbox].map(k => (
                      <label key={k} className="text-xs px-2.5 py-1.5 rounded border cursor-pointer" style={as === k ? { backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "#fff" } : { borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>
                        <input type="radio" name={`as-${id}`} className="sr-only" checked={as === k} onChange={() => setAs(k)} />{FILE_AS_LABEL[k]}
                      </label>
                    ))}
                  </div>
                </fieldset>

                {as === "overhead" && <p className="text-xs" style={muted}>Goes on Purchase invoices as received, with its net, VAT and dates.</p>}
                {as === "po" && (
                  <div className="space-y-2">
                    {d.suggestedPos.length > 0 ? (
                      <div role="radiogroup" aria-label="Suggested purchase orders" className="space-y-1">
                        {d.suggestedPos.map(p => (
                          <label key={p.id} className="flex items-start gap-2 text-sm cursor-pointer rounded px-2 py-1.5" style={{ backgroundColor: poId === p.id ? "rgba(91,141,239,0.12)" : undefined }}>
                            <input type="radio" name={`po-${id}`} checked={poId === p.id} onChange={() => setPoId(p.id)} className="mt-1" />
                            <span className="min-w-0"><span className="text-white">{p.number}{p.forLabel ? ` · ${p.forLabel}` : ""}</span> <span style={muted}>· {p.supplier ?? "no supplier"} · {fmtMoney(p.total)}{p.invoiced ? ` (${fmtMoney(p.invoiced)} invoiced)` : ""}</span>
                              <span className="block text-xs" style={{ color: /already invoiced in full/.test(p.why) ? "rgb(251,191,36)" : "rgb(74,222,128)" }}>{p.why}</span>
                              <PoAllocations p={p} /></span>
                          </label>
                        ))}
                      </div>
                    ) : <p className="text-xs" style={muted}>No PO matches its number or supplier. Find it below, or file it on a job instead.</p>}
                    <input aria-label="Find another purchase order" className={inp} style={inpStyle} placeholder="Find another PO: number, supplier, job or booking" value={poSearch} onChange={e => setPoSearch(e.target.value)} />
                    {poSearch.trim() && (
                      <div className="max-h-48 overflow-auto rounded border" style={{ borderColor: "var(--psg-card-border)" }}>
                        {poList.map(p => (
                          <button key={p.id} type="button" onClick={() => { setPoId(p.id); setPoSearch(""); }} className="w-full text-left px-2 py-1.5 text-xs hover:bg-white/10">
                            <span className="text-white">{p.number}{p.forLabel ? ` · ${p.forLabel}` : ""}</span> <span style={muted}>· {p.supplier ?? "—"} · {fmtMoney(p.total)}</span>
                          </button>
                        ))}
                        {!poList.length && <p className="px-2 py-1.5 text-xs" style={muted}>No PO matches.</p>}
                      </div>
                    )}
                    {chosenPo && <p className="text-xs" style={muted}>On {chosenPo.number}{chosenPo.jobLabel ? `; its net goes on job ${chosenPo.jobLabel}'s costs` : " (no job, so no job cost)"}.</p>}
                  </div>
                )}
                {as === "job" && (
                  <label className="block"><span className="block text-xs mb-1" style={muted}>Job</span>
                    <select className={inp} style={inpStyle} value={jobId ?? ""} onChange={e => setJobId(e.target.value ? Number(e.target.value) : null)}>
                      <option value="">Choose the job…</option>
                      {d.jobs.map(j => <option key={j.id} value={j.id}>{j.number} {j.title}</option>)}
                    </select>
                  </label>
                )}
                {as === "job" && (
                  <label className="block"><span className="block text-xs mb-1" style={muted}>Cost type</span>
                    <select className={inp} style={inpStyle} value={category} onChange={e => setCategory(e.target.value)}>
                      {COST_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                    </select>
                    <span className="block text-xs mt-1" style={muted}>Its net goes on the job&apos;s costs.</span></label>
                )}
                {as === "freelancer" && (
                  <div className="space-y-2">
                    <label className="block"><span className="block text-xs mb-1" style={muted}>Freelancer {d.crew && crewId === d.crew.id && <span style={{ color: "rgb(74,222,128)" }}>· matched from {inv.fromAddress && d.crew.email?.toLowerCase() === inv.fromAddress.toLowerCase() ? "their email" : "the name"}</span>}</span>
                      <select className={inp} style={inpStyle} value={crewId ?? ""} onChange={e => void pickCrew(e.target.value ? Number(e.target.value) : null)}>
                        <option value="">Choose from the crew list…</option>
                        {d.crewList.map(c => <option key={c.id} value={c.id}>{c.name}{c.email ? ` (${c.email})` : ""}</option>)}
                      </select></label>
                    {crewId && d.expenses?.read === false && <a href={`/crew-expenses?add=${crewId}`} target="_blank" rel="noreferrer" className="inline-block text-xs underline" style={{ color: "#93c5fd" }}>Expenses on this invoice? Add them for this person (opens Crew expenses)</a>}
                    {crewId && !bookings.length && <p className="text-xs" style={muted}>No bookings paid by PSG in the last four months. If it&apos;s for an internal job, file it on the job&apos;s costs (Subcontract).</p>}
                    {bookings.length > 0 && (
                      <div role="radiogroup" aria-label="Their bookings" className="space-y-1 max-h-64 overflow-auto">
                        {bookings.map(bk => {
                          const net = Number(f.net) || (Number(f.gross) ? Number(f.gross) - (Number(f.vat) || 0) : 0);
                          // Their approved crew expenses on the booking go on the same invoice
                          const exp = Math.round(((bk.expenses?.approved ?? 0) + readExp) * 100) / 100;
                          const due = bk.expected != null ? Math.round((bk.expected + exp) * 100) / 100 : null;
                          const off = due != null && net > 0 && Math.abs(due - net) >= 0.01;
                          return (
                            <label key={bk.key} className="flex items-start gap-2 text-sm cursor-pointer rounded px-2 py-1.5" style={{ backgroundColor: bookingKey === bk.key ? "rgba(91,141,239,0.12)" : undefined }}>
                              <input type="radio" name={`bk-${id}`} checked={bookingKey === bk.key} onChange={() => setBookingKey(bk.key)} className="mt-1" />
                              <span className="min-w-0"><span className="text-white">{bk.label}</span> <span style={muted}>· {bk.kind === "hire" ? "hire" : "show"}{bk.role ? ` · ${bk.role}` : ""} · {day(bk.from)}{bk.to && bk.to !== bk.from ? ` to ${day(bk.to)}` : ""}</span>
                                <span className="block text-xs" style={{ color: off ? "#fbbf24" : "var(--psg-muted)" }}>
                                  {bk.expected != null ? `Booked at ${fmtMoney(bk.expected)}${exp ? ` + ${fmtMoney(exp)} expenses = ${fmtMoney(due!)}` : ""}${off ? `: the invoice is ${fmtMoney(net)} net` : ", matches the invoice"}` : exp ? `No rate on the booking; ${fmtMoney(exp)} approved expenses` : "No rate on the booking"}
                                  {bk.expenses?.waiting ? ` · ${fmtMoney(bk.expenses.waiting)} of expenses still to check` : ""}
                                  {bk.kind === "hire" && (bk.flag ? (bk.flag.status === "open" ? " · crew pay waiting in Rentals & Crew" : " · crew pay already ticked off") : " · not flagged to pay yet")}
                                </span></span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                    {booking && <p className="text-xs" style={muted}>{booking.kind === "hire" ? "Filing it ticks off their crew pay in Rentals & Crew, with this invoice number as the reference." : `Next, it's matched to ${booking.label}'s budget (usually its crew line).`}</p>}
                  </div>
                )}
                {inv.mailbox === "project" && (as === "po" || as === "freelancer") && d.expenses && (
                  <InvoiceExpensesBox id={id} x={d.expenses} net={Number(f.net) || (Number(f.gross) ? Number(f.gross) - (Number(f.vat) || 0) : 0)} onRead={lines => setD(v => (v && v.expenses ? { ...v, expenses: { ...v.expenses, read: true, lines } } : v))} />
                )}
                <label className="block text-xs space-y-1" style={muted}>
                  <span>Nominal code (Sage)</span>
                  <NominalSelect book={entities.find(e => e.id === entityId)?.sageBook === "tws" ? "tws" : "psg"} ariaLabel="Nominal code" value={nominalCode} onChange={setNominalCode} side="cost"
                    blankLabel={entities.find(e => e.id === entityId)?.sageBook === "tws" ? (d?.supplierTwsNominal ? `The supplier's TWS code: ${d.supplierTwsNominal}` : "TWS Sage's purchase default") : d?.supplierNominal ? `The supplier's code: ${d.supplierNominal}` : "Sage's purchase default"} className={inp} style={inpStyle} />
                </label>
                {as === "budget" && <p className="text-xs" style={muted}>Reads it against every live show&apos;s budget and suggests the line and spend item.</p>}
                {as === "split" && (
                  <div className="space-y-2" role="group" aria-label="Split the invoice">
                    <p className="text-xs" style={muted}>Share its net between jobs, POs, show budgets and overheads. VAT is shared in the same proportion. The supplier is still paid once, and Finance approves it.</p>
                    {parts.map((x, i) => {
                      const costType = x.kind === "job" || (x.kind === "po" && d.pos.find(p => String(p.id) === x.ref)?.jobId);
                      return (
                        <div key={i} className="rounded border p-2 space-y-1.5" style={{ borderColor: "var(--psg-card-border)" }}>
                          <div className="flex flex-wrap gap-1.5 items-center">
                            <select aria-label={`Part ${i + 1}: where it goes`} className={inp} style={{ ...inpStyle, width: "auto" }} value={x.kind} onChange={e => setPart(i, { kind: e.target.value as SplitKind, ref: "" })}>
                              {SPLIT_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                            </select>
                            <input aria-label={`Part ${i + 1}: net amount`} inputMode="decimal" className={inp} style={{ ...inpStyle, width: 120 }} placeholder="Net £" value={x.net} onChange={e => setPart(i, { net: e.target.value })} />
                            {splitLeft != null && splitLeft !== 0 && !money(x.net) && <button type="button" onClick={() => setPart(i, { net: splitLeft.toFixed(2) })} className="text-xs text-blue-400">Use the {fmtMoney(splitLeft)} left</button>}
                            {parts.length > 2 && <button type="button" onClick={() => setParts(l => l.filter((_, j) => j !== i))} className="text-xs ml-auto" style={muted}>Remove</button>}
                          </div>
                          {x.kind === "job" && (
                            <select aria-label={`Part ${i + 1}: job`} className={inp} style={inpStyle} value={x.ref} onChange={e => setPart(i, { ref: e.target.value })}>
                              <option value="">Choose the job…</option>
                              {d.jobs.map(j => <option key={j.id} value={j.id}>{j.number} {j.title}</option>)}
                            </select>
                          )}
                          {x.kind === "po" && (
                            <select aria-label={`Part ${i + 1}: purchase order`} className={inp} style={inpStyle} value={x.ref} onChange={e => setPart(i, { ref: e.target.value })}>
                              <option value="">Choose the purchase order…</option>
                              {d.pos.map(p => <option key={p.id} value={p.id}>{p.number}{p.forLabel ? ` · ${p.forLabel}` : ""} · {p.supplier ?? "no supplier"}</option>)}
                            </select>
                          )}
                          {x.kind === "budget" && (
                            <select aria-label={`Part ${i + 1}: show budget line`} className={inp} style={inpStyle} value={x.ref} onChange={e => setPart(i, { ref: e.target.value })}>
                              <option value="">Choose the show and budget line…</option>
                              {(d.lines ?? []).map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
                            </select>
                          )}
                          {costType && (
                            <select aria-label={`Part ${i + 1}: cost type`} className={inp} style={{ ...inpStyle, width: "auto" }} value={x.category} onChange={e => setPart(i, { category: e.target.value })}>
                              {COST_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                            </select>
                          )}
                        </div>
                      );
                    })}
                    <div className="flex flex-wrap gap-3 items-center text-xs">
                      <button type="button" onClick={() => setParts(l => [...l, newRow()])} className="text-blue-400">+ Add a part</button>
                      <span style={{ color: splitLeft === 0 ? "rgb(74,222,128)" : "#fbbf24" }}>
                        {invNet == null ? "Fill in the invoice's net first" : `${fmtMoney(shared)} of ${fmtMoney(invNet)} shared out${splitLeft ? ` · ${fmtMoney(Math.abs(splitLeft))} ${splitLeft > 0 ? "left" : "too much"}` : ""}`}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 items-center">
                  {as === "budget" || (as === "freelancer" && booking?.kind === "show")
                    ? <button type="button" disabled={!!busy || !entityId || (as === "freelancer" && !booking)} onClick={startMatch} className="text-white px-4 py-2 rounded text-sm font-medium disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Loading…" : as === "freelancer" && booking ? `Match to ${booking.label}'s budget` : "Match to a show budget"}</button>
                    : <button type="button" disabled={!!busy || !entityId || (as === "po" && !poId) || (as === "job" && !jobId) || (as === "freelancer" && !booking) || (as === "split" && !splitReady)} onClick={() => fileIt()} className="text-white px-4 py-2 rounded text-sm font-medium disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy === "filing" ? "Filing…" : "File it"}</button>}
                  {dirty && <button type="button" onClick={() => void save()} className="text-xs px-3 py-1.5 rounded border text-white" style={{ borderColor: "var(--psg-card-border)" }}>Save details</button>}
                  {aside == null
                    ? <button type="button" onClick={() => setAside("")} className="text-xs ml-auto" style={muted}>Set aside…</button>
                    : <span className="flex gap-1.5 items-center ml-auto">
                        <input aria-label="Why it's set aside" className={inp} style={{ ...inpStyle, width: 220 }} placeholder="e.g. a statement, already paid" value={aside} onChange={e => setAside(e.target.value)} />
                        <button type="button" onClick={setAsideNow} className="text-xs px-3 py-1.5 rounded border text-white whitespace-nowrap" style={{ borderColor: "var(--psg-card-border)" }}>Set aside</button>
                      </span>}
                </div>
              </div>
            )}

            {waiting && matchFile && (
              <div className="space-y-2">
                <button type="button" onClick={() => setMatchFile(null)} className="text-xs" style={muted}>← Back to the other choices</button>
                <InvoiceMatcher initialFile={matchFile} productionId={as === "freelancer" ? booking?.productionId ?? undefined : undefined} onFiled={x => void fileIt({ expenseId: x.expenseId })} />
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/** Freelancer invoices (11 Dec 2026): the expense lines read from the invoice. Filing it keeps the labour
 *  on the PO or booking and sends these to Crew expenses, waiting to be checked. */
function InvoiceExpensesBox({ id, x, net, onRead }: { id: number; x: InvExpenses; net: number; onRead: (lines: InvExpenseLine[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const muted = { color: "var(--psg-muted)" };
  async function read() {
    setBusy(true); setErr("");
    const r = await fetch(`/api/emailed-invoices/${id}/expenses`, { method: "POST" }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setBusy(false);
    if (!r?.ok) return setErr(j?.error ?? "Couldn't read it. Try again.");
    // the server sends the lines as read; work out what's paid the same way
    onRead((j.lines as InvExpenseLine[]).map(l => {
      // paid what they invoiced; mileage charged to the client at the Hub's rate (11 Dec 2026)
      const charge = l.kind === "mileage" && l.miles != null ? Math.round(l.miles * x.mileRate * 100) / 100 : l.amount;
      return { ...l, pay: l.amount ?? charge, differs: l.kind === "mileage" && l.miles != null && l.amount != null && Math.abs(l.amount - charge!) >= 0.01 ? Math.round((l.amount - charge!) * 100) / 100 : null };
    }));
  }
  const todo = x.lines.filter(l => !l.addedId);
  const total = Math.round(todo.reduce((a, l) => a + (l.pay ?? 0), 0) * 100) / 100;
  const pence = Math.round(x.mileRate * 1000) / 10;
  return (
    <section className="rounded border p-3 space-y-2" style={{ borderColor: "var(--psg-card-border)" }} aria-label="Expenses on this invoice">
      <p className="text-xs font-semibold text-white">Expenses on this invoice</p>
      {!x.read ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs" style={muted}>This invoice came in before expense lines were read.</span>
          {x.canRead && <button type="button" disabled={busy} onClick={() => void read()} className="text-xs px-3 py-1.5 rounded border text-white disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)" }}>{busy ? "Reading…" : "Read the expense lines"}</button>}
        </div>
      ) : !x.lines.length ? (
        <p className="text-xs" style={muted}>None found on it: it&apos;s all labour.</p>
      ) : (
        <>
          <ul className="space-y-1">
            {x.lines.map((l, i) => (
              <li key={i} className="flex justify-between gap-3 text-xs">
                <span className="min-w-0"><span className="text-white">{l.kind === "train" ? "Train" : l.kind === "mileage" ? "Mileage" : "Other"}</span> <span style={muted}>· {l.description}{l.date ? ` · ${day(l.date)}` : ""}</span>
                  {l.kind === "mileage" && l.miles != null && <span className="block" style={l.differs ? { color: "#fbbf24" } : muted}>{l.miles} miles{l.differs ? `: invoiced at a different rate. They're paid ${fmtMoney(l.amount!)} as invoiced; the client is charged ${pence}p a mile (${fmtMoney(Math.round((l.amount! - l.differs) * 100) / 100)})` : ` at ${pence}p`}</span>}
                  {l.addedId && <span className="block" style={{ color: "rgb(74,222,128)" }}>In Crew expenses</span>}</span>
                <span className="text-white shrink-0">{l.pay != null ? fmtMoney(l.pay) : "?"}</span>
              </li>
            ))}
          </ul>
          {todo.length > 0 && <p className="text-xs" style={muted}>When you file it, the labour{net > 0 ? ` (${fmtMoney(Math.round((net - total) * 100) / 100)} net)` : ""} stays on the PO or booking and these {fmtMoney(total)} go to Crew expenses to be checked, with this invoice as the receipt.</p>}
        </>
      )}
      {err && <p role="alert" className="text-xs text-red-400">{err}</p>}
    </section>
  );
}

/** What's been invoiced against a PO (11 Dec 2026): each invoice filed on it, its net, any expenses that
 *  went to Crew expenses instead, and so what counts against the PO; then what's left. */
function PoAllocations({ p }: { p: PoOption }) {
  const list = p.allocations ?? [];
  if (!list.length) return null;
  return (
    <span className="block text-xs mt-0.5" style={muted}>
      {list.map(a => (
        <span key={a.id} className="block">
          {a.invoiceNumber ? `Invoice ${a.invoiceNumber}` : "An invoice"}{a.date ? `, ${fmtDate(a.date)}` : ""}: {fmtMoney(a.net)} net
          {a.expenses > 0.005 ? ` less ${fmtMoney(a.expenses)} expenses (to Crew expenses) = ${fmtMoney(a.onPo)} on the PO` : " on the PO"}
        </span>
      ))}
      <span className="block">{fmtMoney(p.invoiced)} of {fmtMoney(p.total)} invoiced · {fmtMoney(Math.max(0, Math.round((p.total - p.invoiced) * 100) / 100))} left</span>
    </span>
  );
}
