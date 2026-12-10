"use client";

// A staffing coster (3 Dec 2026): the PM's day-by-day crew costing, like PSG's spreadsheet.
// Days across the top (label + date), positions down the side grouped by department (each with its
// account code), how much of each day each position works, and the totals. Then sign-off: the
// producer by an emailed link, someone at PSG, or recorded as agreed outside the Hub. Signed off,
// each department's total goes on the Budget as its own line.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { costerTotals, insertDay, isContingency, CONTINGENCY, newId, pliState, COSTER_STATUS, SIGNOFF_ROUTE, type CosterContent, type CosterRow, type CosterStatus } from "@/lib/staffingCoster";
import type { CosterForPdf } from "@/lib/costerPdf";
import { londonToday } from "@/lib/today";
// The PDF tools load only when someone downloads one, not with the page (round 4 audit)
const downloadCosterPDF = async (c: CosterForPdf) => (await import("@/lib/costerPdf")).downloadCosterPDF(c);
import type { CosterOut } from "@/lib/staffingCosterServer";
import type { CrewMember } from "../../shared";
import CosterCrewing from "@/components/CosterCrewing";
import { chargeAsDayRate, type ClientCharge } from "@/lib/crewPayRules";

type Out = Omit<CosterOut, "decidedAt" | "sentAt" | "createdAt" | "updatedAt"> & { decidedAt: string | null; sentAt: string | null; message?: string };
type Approver = { id: number; name: string | null };

// The page scrolls as normal; once the date row goes under the top bar a copy of it floats there (kept in line
// with the grid's sideways scroll), and the sideways scrollbar sits at the bottom of the screen.
const TOP_BAR = 56;
// Name and Position stay pinned on the left while scrolling across; fixed widths so Position knows where to sit.
const NAME_W = 200, POS_W = 190;
const nameCol: React.CSSProperties = { width: NAME_W, minWidth: NAME_W, maxWidth: NAME_W };
const posCol: React.CSSProperties = { left: NAME_W, width: POS_W, minWidth: POS_W, maxWidth: POS_W, boxShadow: "inset -1px 0 0 var(--psg-card-border)" };
const head: React.CSSProperties = { background: "var(--psg-card-bg)", boxShadow: "inset 0 -1px 0 var(--psg-card-border)" };
const card: React.CSSProperties = { backgroundColor: "var(--psg-card-bg)", border: "1px solid var(--psg-card-border)", borderRadius: 8 };
const muted: React.CSSProperties = { color: "var(--psg-muted)" };
const field: React.CSSProperties = { backgroundColor: "var(--psg-dark-bg)", border: "1px solid var(--psg-card-border)", color: "#fff", borderRadius: 4, padding: "6px 8px", fontSize: 13, width: "100%" };
const cell: React.CSSProperties = { ...field, padding: "4px 2px", textAlign: "center", width: 44 };
const btn: React.CSSProperties = { backgroundColor: "var(--psg-blue)", color: "#fff", borderRadius: 6, padding: "8px 14px", fontSize: 13, fontWeight: 600 };
const btnLine: React.CSSProperties = { border: "1px solid var(--psg-card-border)", color: "#fff", borderRadius: 6, padding: "8px 14px", fontSize: 13, fontWeight: 600 };
const money = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const fmtShort = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const STATUS_TONE: Record<CosterStatus, React.CSSProperties> = {
  draft: { background: "rgba(255,255,255,0.08)", color: "#fff" },
  sent: { background: "rgba(245,158,11,0.18)", color: "#fcd34d" },
  changes: { background: "rgba(239,68,68,0.18)", color: "#fca5a5" },
  signed_off: { background: "rgba(34,197,94,0.18)", color: "#86efac" },
};

async function call<T>(url: string, method: string, body?: unknown): Promise<T | null> {
  const r = await fetch(url, { method, headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { await alertDialog(j.error ?? "That didn't work. Try again."); return null; }
  return j as T;
}

export default function CosterEditor({ productionId, costerId }: { productionId: number; costerId: number }) {
  const U = `/api/costers/${costerId}`;
  const router = useRouter();
  const [c, setC] = useState<Out | null>(null);
  const [name, setName] = useState("");
  const [content, setContent] = useState<CosterContent | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [crewList, setCrewList] = useState<CrewMember[]>([]);
  const [approvers, setApprovers] = useState<Approver[]>([]);
  const [panel, setPanel] = useState<null | "client" | "psg" | "manual" | "changes">(null);
  const [form, setForm] = useState({ name: "", email: "", approverId: "", agreedBy: "", date: londonToday(), note: "" });
  const [missing, setMissing] = useState(false);
  const [datesOpen, setDatesOpen] = useState(false);
  const [dragDay, setDragDay] = useState<string | null>(null);
  const [overDay, setOverDay] = useState<string | null>(null);
  const [gripDay, setGripDay] = useState<string | null>(null);
  // Dragging positions into order, within their own department (from the ⠿ handle)
  const [dragRow, setDragRow] = useState<string | null>(null);
  const [overRow, setOverRow] = useState<string | null>(null);
  const [gripRow, setGripRow] = useState<string | null>(null); // drags start from the ⠿ handle only, so the boxes stay easy to type in

  const take = useCallback((o: Out) => { setC(o); setName(o.name); setContent(o.content); setDirty(false); }, []);
  useEffect(() => {
    (async () => {
      const r = await fetch(U);
      if (!r.ok) { setMissing(true); return; }
      take(await r.json());
      const [crew, list] = await Promise.all([fetch("/api/crew").then(x => (x.ok ? x.json() : [])), fetch(`/api/productions/${productionId}/costers`).then(x => (x.ok ? x.json() : null))]);
      setCrewList(Array.isArray(crew) ? crew : crew.crew ?? []);
      if (list) setApprovers(list.approvers);
    })();
  }, [U, productionId, take]);
  // Leaving with unsaved changes
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const totals = useMemo(() => (content ? costerTotals(content) : null), [content]);

  // Floating date row + bottom scrollbar (see TOP_BAR above)
  const boxRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const headRef = useRef<HTMLTableSectionElement>(null);
  const floatRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [floatHead, setFloatHead] = useState(false);
  const [colW, setColW] = useState<number[]>([]);
  const [barW, setBarW] = useState(0);
  const ready = !!(c && content);
  useEffect(() => {
    const box = boxRef.current, table = tableRef.current, headEl = headRef.current, bar = barRef.current;
    if (!ready || !box || !table || !headEl || !bar) return;
    const measure = () => {
      const w = [...headEl.rows[0].cells].map(x => x.getBoundingClientRect().width);
      setColW(old => (old.join() === w.join() ? old : w));
      setBarW(box.scrollWidth);
      bar.style.display = box.scrollWidth > box.clientWidth + 1 ? "" : "none";
    };
    const place = () => {
      const h = headEl.getBoundingClientRect(), t = table.getBoundingClientRect();
      setFloatHead(h.top < TOP_BAR && t.bottom > TOP_BAR + h.height * 2);
    };
    const sync = (from: HTMLElement) => () => {
      const x = from.scrollLeft;
      for (const el of [box, bar, floatRef.current]) if (el && el !== from && el.scrollLeft !== x) el.scrollLeft = x;
    };
    const onBox = sync(box), onBar = sync(bar);
    measure(); place();
    const ro = new ResizeObserver(() => { measure(); place(); onBox(); });
    ro.observe(table); ro.observe(box);
    box.addEventListener("scroll", onBox, { passive: true });
    bar.addEventListener("scroll", onBar, { passive: true });
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => { ro.disconnect(); box.removeEventListener("scroll", onBox); bar.removeEventListener("scroll", onBar); window.removeEventListener("scroll", place); window.removeEventListener("resize", place); };
  }, [ready]);
  // A fresh float needs the current sideways position
  useEffect(() => { if (floatHead && floatRef.current && boxRef.current) floatRef.current.scrollLeft = boxRef.current.scrollLeft; }, [floatHead, colW]);
  const crewById = useMemo(() => new Map(crewList.map(x => [x.id, x])), [crewList]);

  // The one crew rate card's client charges (7 Dec 2026; moved above the early returns 10 Dec, as
  // hooks after them crash the page when it finishes loading): typing a position on the card fills an empty day rate
  const [cardCharges, setCardCharges] = useState<Record<string, number>>({});
  const [cardPositions, setCardPositions] = useState<string[]>([]);
  useEffect(() => {
    fetch("/api/crew-pay-rates").then(r => (r.ok ? r.json() : { rates: [] })).then((j: { rates?: (ClientCharge & { position: string })[] }) => {
      const m: Record<string, number> = {};
      for (const c of j.rates ?? []) { const d = chargeAsDayRate(c); if (d != null) m[c.position.trim().toLowerCase()] = d; }
      setCardCharges(m); setCardPositions((j.rates ?? []).map(c => c.position));
    }).catch(() => {});
  }, []);

  if (missing) return <div className="py-20 text-center" style={muted}>This coster isn&apos;t there, or you can&apos;t open this production&apos;s crew. <Link href={`/productions/${productionId}?section=crew`} className="underline">Back to the production</Link></div>;
  if (!c || !content || !totals) return <div className="py-20 text-center" style={muted}>Loading…</div>;

  const edit = (f: (x: CosterContent) => CosterContent) => { setContent(x => (x ? f(x) : x)); setDirty(true); };
  const setRow = (id: string, patch: Partial<CosterRow>) => edit(x => ({ ...x, rows: x.rows.map(r => (r.id === id ? { ...r, ...patch } : r)) }));
  const setPosition = (r: CosterRow, position: string) => {
    const fill = r.rate == null || String(r.rate) === "" ? cardCharges[position.trim().replace(/\s+/g, " ").toLowerCase()] : undefined;
    setRow(r.id, fill != null ? { position, rate: fill } : { position });
  };
  const rowTotal = new Map(totals.rows.map(r => [r.id, r]));

  async function save() {
    if (!content) return;
    if (c && c.status !== "draft" && !(await confirmDialog(c.status === "signed_off" ? "This coster is signed off. Saving changes makes it a draft again, and it will need signing off again (its budget lines stay until then)." : "This coster is waiting for sign-off. Saving changes takes it back: you'll need to send it again.", { confirmLabel: "Save changes" }))) return;
    setSaving(true);
    const o = await call<Out>(U, "PUT", { name, content });
    setSaving(false);
    if (o) take(o);
  }
  async function act(url: string, method: string, body?: unknown) {
    if (dirty && !(await confirmDialog("Save your changes first? Sign-off uses the coster as it's saved.", { confirmLabel: "Save and carry on" }))) return;
    if (dirty) { const o = await call<Out>(U, "PUT", { name, content }); if (!o) return; take(o); }
    const o = await call<Out>(url, method, body);
    if (o) { take(o); setPanel(null); if (o.message) await alertDialog(o.message); }
  }
  async function remove() {
    if (!(await confirmDialog(`Delete the coster "${c!.name}"? This can't be undone. Budget lines made from it stay on the Budget.`, { danger: true, confirmLabel: "Delete" }))) return;
    if (await call(U, "DELETE")) router.push(`/productions/${productionId}?section=crew`);
  }
  async function saveAsSetup() {
    if (dirty) { await alertDialog("Save your changes first, then save it as the standard setup."); return; }
    if (!(await confirmDialog("Make this coster's departments, account codes, positions and rates the standard setup for every new coster? People, dates and days worked aren't copied, and costers already made don't change.", { confirmLabel: "Save as the standard setup" }))) return;
    // Its day labels (and notes) only go in if asked: they're often particular to one show
    let labels = content!.days.map(d => d.label);
    while (labels.length && !labels[labels.length - 1]) labels = labels.slice(0, -1);
    const now = await fetch("/api/coster-setup").then(r => (r.ok ? r.json() : null)).catch(() => null) as { setup?: { days?: { label: string }[] } } | null;
    const nowLabels = (now?.setup?.days ?? []).map(d => d.label);
    let withDays = false;
    if (labels.length && labels.join("|") !== nowLabels.join("|")) {
      const shown = labels.slice(0, 4).filter(Boolean).join(", ");
      withDays = await confirmDialog(`Use this coster's day labels and notes too (${shown}${labels.length > 4 ? "…" : ""}, ${labels.length} days)? Otherwise new costers keep the standard's days${nowLabels.length ? `: ${nowLabels.filter(Boolean).join(", ")}` : ""}.`, { confirmLabel: "Use its days too", cancelLabel: "Keep the standard's days" });
    }
    const r = await fetch(`/api/costers/${c!.id}/setup`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ withDays }) });
    const j = await r.json().catch(() => ({}));
    await alertDialog(r.ok ? `Saved. New costers will start with these ${j.departments} departments and ${j.positions} positions${j.withDays ? ", and this coster's day labels" : ""}.` : j.error ?? "That didn't work");
  }
  function addDay() {
    const lastDate = [...content!.days].reverse().find(d => d.date)?.date;
    const date = lastDate ? new Date(Date.parse(`${lastDate}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10) : null;
    edit(x => ({ ...x, days: [...x.days, { id: newId(), label: "", date }] }));
  }
  const plusDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const setDay = (id: string, patch: Partial<{ label: string; date: string | null }>) => edit(x => ({ ...x, days: x.days.map(y => (y.id === id ? { ...y, ...patch } : y)) }));
  function addDays(n: number) {
    edit(x => {
      let last = [...x.days].reverse().find(d => d.date)?.date ?? null;
      const more = Array.from({ length: Math.max(1, Math.min(n, 31)) }, () => { last = last ? plusDays(last, 1) : null; return { id: newId(), label: "", date: last }; });
      return { ...x, days: [...x.days, ...more] };
    });
  }
  const addNextTo = (id: string, where: "before" | "after") => edit(x => insertDay(x, id, where));
  const dayName = (d: { label: string; date: string | null }, i: number) => d.date ? `${WD[new Date(`${d.date}T00:00:00Z`).getUTCDay()]} ${fmtShort(d.date)}` : d.label || `day ${i + 1}`;
  const moveDay = (id: string, by: -1 | 1) => edit(x => {
    const i = x.days.findIndex(d => d.id === id), j = i + by;
    if (i < 0 || j < 0 || j >= x.days.length) return x;
    const days = [...x.days]; [days[i], days[j]] = [days[j], days[i]];
    return { ...x, days };
  });
  /** Move every dated day so the first one lands on `start`, keeping the gaps between them. */
  function shiftDates(start: string) {
    const first = content!.days.find(d => d.date)?.date;
    if (!first || !start) return;
    const by = Math.round((Date.parse(`${start}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86_400_000);
    if (by) edit(x => ({ ...x, days: x.days.map(d => (d.date ? { ...d, date: plusDays(d.date, by) } : d)) }));
  }
  /** Drag and drop in the Dates panel: put the dragged day where it was dropped. */
  const dropDay = (onto: string) => {
    const from = dragDay;
    setDragDay(null); setOverDay(null);
    if (!from || from === onto) return;
    edit(x => {
      const days = [...x.days];
      const i = days.findIndex(d => d.id === from), j = days.findIndex(d => d.id === onto);
      if (i < 0 || j < 0) return x;
      const [moved] = days.splice(i, 1);
      days.splice(j, 0, moved);
      return { ...x, days };
    });
  };
  const dragRowDept = dragRow ? content?.rows.find(r => r.id === dragRow)?.deptId ?? null : null;
  const dropRow = (onto: string) => {
    const from = dragRow;
    setDragRow(null); setOverRow(null); setGripRow(null);
    if (!from || from === onto) return;
    edit(x => {
      const rows = [...x.rows];
      const i = rows.findIndex(r => r.id === from), j = rows.findIndex(r => r.id === onto);
      if (i < 0 || j < 0 || rows[i].deptId !== rows[j].deptId) return x; // only within its department
      const [moved] = rows.splice(i, 1);
      rows.splice(j, 0, moved);
      return { ...x, rows };
    });
  };
  const sortDays = () => edit(x => ({ ...x, days: [...x.days].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "")) }));
  async function removeDay(id: string) {
    const used = content!.rows.some(r => r.days[id]);
    if (used && !(await confirmDialog("Remove this day? The days worked on it go too.", { confirmLabel: "Remove day" }))) return;
    edit(x => ({ ...x, days: x.days.filter(d => d.id !== id), rows: x.rows.map(r => ({ ...r, days: Object.fromEntries(Object.entries(r.days).filter(([k]) => k !== id)) })) }));
  }
  function addDept() {
    const d = { id: newId(), name: `Department ${content!.departments.length + 1}`, code: null };
    const blank = { deptId: d.id, crewId: null, name: null, rate: null, days: {} };
    edit(x => ({ ...x, departments: [...x.departments, d], rows: [...x.rows, { ...blank, id: newId(), position: "Position" }, { ...blank, id: newId(), position: CONTINGENCY }] }));
  }
  async function removeDept(id: string) {
    if (!(await confirmDialog("Remove this department and its positions?", { confirmLabel: "Remove" }))) return;
    edit(x => ({ ...x, departments: x.departments.filter(d => d.id !== id), rows: x.rows.filter(r => r.deptId !== id) }));
  }
  const addRow = (deptId: string) => edit(x => {
    const last = [...x.rows].reverse().findIndex(r => r.deptId === deptId);
    let at = last === -1 ? x.rows.length : x.rows.length - last;
    // New positions go above the department's Contingency row, which stays last
    if (at > 0 && x.rows[at - 1].deptId === deptId && isContingency(x.rows[at - 1].position)) at--;
    const rows = [...x.rows]; rows.splice(at, 0, { id: newId(), deptId, position: "", crewId: null, name: null, rate: null, days: {} });
    return { ...x, rows };
  });
  const fillRow = (r: CosterRow) => setRow(r.id, { days: Object.fromEntries(content!.days.filter(d => d.date).map(d => [d.id, 1])) });

  const pliOf = (r: CosterRow) => {
    if (!r.crewId) return null;
    const m = crewById.get(r.crewId);
    return m ? pliState(m.insuranceExpiry, content.days) : (c.crew[String(r.crewId)]?.pli ?? null);
  };
  const locked = c.status === "sent";
  const headCells = (
    <>
                <th className="sticky left-0 z-30 px-2 py-2 text-left text-xs font-semibold" style={{ ...muted, ...head, ...nameCol }}>Name</th>
                <th className="sticky z-30 px-2 py-2 text-left text-xs font-semibold" style={{ ...muted, ...head, ...posCol, boxShadow: "inset -1px -1px 0 var(--psg-card-border)" }}>Position</th>
                <th className="px-1 py-2 text-xs font-semibold" style={{ ...muted, ...head }}>PLI?</th>
                <th className="px-1 py-2 text-xs font-semibold" style={{ ...muted, ...head }}>Rate</th>
                {content.days.map((d, i) => (
                  <th key={d.id} className="group relative px-1 py-1 align-bottom" style={{ ...head, minWidth: 58 }}>
                    {!locked && (
                      <>
                        <button type="button" onClick={() => addNextTo(d.id, "before")} aria-label={`Add a day before ${dayName(d, i)}`} title="Add a day before" className="opacity-0 group-hover:opacity-100 focus:opacity-100 absolute top-1/2 z-20 flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded-full text-[12px] font-bold leading-none" style={{ left: -8, color: "#0f172a", background: "#93c5fd", boxShadow: "0 0 0 2px var(--psg-card-bg, #0f172a)" }}>+</button>
                        <button type="button" onClick={() => addNextTo(d.id, "after")} aria-label={`Add a day after ${dayName(d, i)}`} title="Add a day after" className="opacity-0 group-hover:opacity-100 focus:opacity-100 absolute top-1/2 z-20 flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded-full text-[12px] font-bold leading-none" style={{ right: -8, color: "#0f172a", background: "#93c5fd", boxShadow: "0 0 0 2px var(--psg-card-bg, #0f172a)" }}>+</button>
                      </>
                    )}
                    <button type="button" onClick={() => setDatesOpen(true)} title="Change the dates" className="flex flex-col items-center w-full rounded hover:bg-white/5 px-1 py-1">
                      <span className="text-[10px] font-semibold uppercase leading-tight text-center" style={{ color: "#c7d2fe", maxWidth: 70 }}>{d.label || "\u00a0"}</span>
                      <span className="text-[11px] font-semibold text-white">{d.date ? WD[new Date(`${d.date}T00:00:00Z`).getUTCDay()] : "No date"}</span>
                      <span className="text-[10px]" style={muted}>{d.date ? `${d.date.slice(8, 10)}/${d.date.slice(5, 7)}/${d.date.slice(2, 4)}` : "\u00a0"}</span>
                    </button>
                  </th>
                ))}
                <th className="px-1 py-2 align-bottom" style={head}><button type="button" onClick={() => { addDay(); setDatesOpen(true); }} disabled={locked} className="text-xs font-semibold whitespace-nowrap" style={{ color: "var(--psg-blue-light, #93c5fd)" }}>+ Day</button></th>
                <th className="px-2 py-2 text-xs font-semibold" style={{ ...muted, ...head }}>Days</th>
                <th className="px-2 py-2 text-right text-xs font-semibold" style={{ ...muted, ...head }}>Total</th>
                <th style={head} />
    </>
  );
  return (
    <div className="space-y-4 pb-16">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="text-xs" style={muted}><Link href={`/productions/${productionId}?section=crew`} className="hover:underline">{c.production?.name ?? "Production"} › Crew</Link> › Staffing coster</div>
          <input aria-label="Coster name" value={name} maxLength={80} onChange={e => { setName(e.target.value); setDirty(true); }} className="text-2xl font-bold text-white bg-transparent border-b border-transparent focus:border-white/30 outline-none" style={{ minWidth: 260 }} />
          <div className="flex flex-wrap gap-2 items-center text-sm">
            <span className="text-xs font-semibold px-2 py-0.5 rounded" style={STATUS_TONE[c.status as CosterStatus]}>{COSTER_STATUS[c.status as CosterStatus]}</span>
            {c.production?.productionManager && <span style={muted}>Production Manager: {c.production.productionManager}</span>}
          </div>
        </div>
        <div className="flex gap-2 flex-wrap items-center">
          <span className="text-2xl font-bold text-white mr-2">{money(totals.total)}</span>
          <button type="button" style={btnLine} onClick={() => downloadCosterPDF({ ...c, content, name, crew: Object.fromEntries(content.rows.filter(r => r.crewId).map(r => [String(r.crewId), { name: crewById.get(r.crewId!)?.name ?? c.crew[String(r.crewId)]?.name ?? "", pli: pliOf(r) ?? undefined }])) })}>Download PDF</button>
          <button type="button" style={{ ...btn, opacity: dirty ? 1 : 0.5 }} disabled={!dirty || saving} onClick={save}>{saving ? "Saving…" : dirty ? "Save" : "Saved"}</button>
        </div>
      </div>

      {/* Sign-off */}
      <SignOff c={c} panel={panel} setPanel={setPanel} form={form} setForm={setForm} approvers={approvers} act={act} U={U} />
      {!dirty && <CosterCrewing key={`${c.status}-${c.decidedAt ?? "x"}-${c.totals.total}-${c.totals.days}`} costerId={costerId} productionId={productionId} status={c.status} />}

      {/* The dates: labels, dates, order; add or remove days */}
      <div style={card} className="p-3">
        <div className="flex flex-wrap items-center gap-2 justify-between">
          <button type="button" onClick={() => setDatesOpen(o => !o)} className="text-sm font-semibold text-white">
            {datesOpen ? "▾" : "▸"} Dates <span className="font-normal" style={muted}>· {content.days.length} {content.days.length === 1 ? "day" : "days"}{(() => { const ds = content.days.map(d => d.date).filter(Boolean).sort() as string[]; return ds.length ? `, ${fmtShort(ds[0])} to ${fmtShort(ds[ds.length - 1])}` : ""; })()}</span>
          </button>
          {!datesOpen && <button type="button" onClick={() => setDatesOpen(true)} disabled={locked} className="text-xs font-semibold" style={{ color: "#93c5fd" }}>Change dates</button>}
        </div>
        {datesOpen && (
          <div className="mt-3 space-y-3">
            {locked && <p className="text-xs" style={muted}>It&apos;s waiting for sign-off. Take it back to change the dates.</p>}
            <div className="space-y-1.5">
              {content.days.map((d, i) => (
                <div key={d.id} className="flex flex-wrap items-center gap-2 rounded"
                  draggable={!locked && gripDay === d.id}
                  onDragStart={e => { setDragDay(d.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", d.id); }}
                  onDragOver={e => { if (!dragDay) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (overDay !== d.id) setOverDay(d.id); }}
                  onDragLeave={() => { if (overDay === d.id) setOverDay(null); }}
                  onDrop={e => { e.preventDefault(); dropDay(d.id); }}
                  onDragEnd={() => { setDragDay(null); setOverDay(null); setGripDay(null); }}
                  style={{ opacity: dragDay === d.id ? 0.4 : 1, boxShadow: overDay === d.id && dragDay !== d.id ? "inset 0 2px 0 #93c5fd" : undefined }}>
                  {!locked && <span aria-hidden title="Drag to move" onMouseDown={() => setGripDay(d.id)} onMouseUp={() => setGripDay(null)} className="cursor-grab select-none text-sm px-1" style={muted}>⠿</span>}
                  <span className="text-xs w-6 text-right" style={muted}>{i + 1}</span>
                  <input aria-label={`Label for day ${i + 1}`} value={d.label} maxLength={30} placeholder="e.g. Travel / In, Reh / Perf" disabled={locked} onChange={e => setDay(d.id, { label: e.target.value })} style={{ ...field, width: 200 }} />
                  <input aria-label={`Date for day ${i + 1}`} type="date" value={d.date ?? ""} disabled={locked} onChange={e => setDay(d.id, { date: e.target.value || null })} style={{ ...field, width: 150 }} />
                  <span className="text-xs w-9" style={muted}>{d.date ? WD[new Date(`${d.date}T00:00:00Z`).getUTCDay()] : "No date"}</span>
                  <button type="button" disabled={locked || i === 0} onClick={() => moveDay(d.id, -1)} aria-label={`Move day ${i + 1} earlier`} className="text-xs px-1.5" style={muted}>↑</button>
                  <button type="button" disabled={locked || i === content.days.length - 1} onClick={() => moveDay(d.id, 1)} aria-label={`Move day ${i + 1} later`} className="text-xs px-1.5" style={muted}>↓</button>
                  <button type="button" disabled={locked} onClick={() => addNextTo(d.id, "before")} aria-label={`Add a day before ${dayName(d, i)}`} className="text-xs font-semibold" style={{ color: "#93c5fd" }}>+ Before</button>
                  <button type="button" disabled={locked} onClick={() => addNextTo(d.id, "after")} aria-label={`Add a day after ${dayName(d, i)}`} className="text-xs font-semibold" style={{ color: "#93c5fd" }}>+ After</button>
                  <button type="button" disabled={locked} onClick={() => removeDay(d.id)} className="text-xs" style={{ color: "#fca5a5" }}>Remove</button>
                </div>
              ))}
            </div>
            {!locked && (
              <div className="flex flex-wrap items-end gap-3 pt-2 border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                <button type="button" onClick={() => addDays(1)} className="text-xs font-semibold" style={{ color: "#93c5fd" }}>+ Add a day</button>
                <button type="button" onClick={() => addDays(7)} className="text-xs font-semibold" style={{ color: "#93c5fd" }}>+ Add a week</button>
                <button type="button" onClick={sortDays} className="text-xs font-semibold" style={{ color: "#93c5fd" }}>Put in date order</button>
                {content.days.some(d => d.date) && (
                  <label className="text-xs flex items-center gap-2" style={muted}>Move all the dates to start on
                    <input type="date" aria-label="New first date" value={content.days.find(d => d.date)?.date ?? ""} onChange={e => shiftDates(e.target.value)} style={{ ...field, width: 150 }} />
                  </label>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* The grid */}
      <div className="relative">
      {/* Floating copy of the date row, shown once the real one has gone under the top bar */}
      <div className="sticky z-30" style={{ top: TOP_BAR, height: 0 }} aria-hidden={!floatHead}>
        <div ref={floatRef} className="absolute inset-x-0 top-0 overflow-hidden" style={{ ...card, borderRadius: 0, borderTop: "none", boxShadow: "0 6px 12px rgba(0,0,0,0.35)", visibility: floatHead && colW.length ? "visible" : "hidden" }}>
          <table className="text-sm" style={{ borderCollapse: "separate", borderSpacing: 0, tableLayout: "fixed", width: colW.reduce((a, b) => a + b, 0) }}>
            <colgroup>{colW.map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
            <thead><tr>{headCells}</tr></thead>
          </table>
        </div>
      </div>
      <div ref={boxRef} style={card} className="overflow-x-auto coster-grid">
        <table ref={tableRef} className="text-sm" style={{ borderCollapse: "separate", borderSpacing: 0, minWidth: "100%" }}>
          <thead ref={headRef}>
            <tr>
              {headCells}
            </tr>
          </thead>
          <tbody>
            {content.departments.map(dept => {
              const dt = totals.departments.find(x => x.id === dept.id)!;
              return [
                <tr key={`h${dept.id}`} style={{ background: "rgba(255,255,255,0.04)" }}>
                  <td className="sticky left-0 z-10 px-2 py-2" style={{ background: "#1b2540", ...nameCol }}>
                    <input aria-label="Department" value={dept.name} maxLength={60} disabled={locked} onChange={e => edit(x => ({ ...x, departments: x.departments.map(y => (y.id === dept.id ? { ...y, name: e.target.value } : y)) }))} style={{ ...field, fontWeight: 700, textTransform: "uppercase", background: "transparent" }} />
                  </td>
                  <td className="sticky z-10 px-2 py-2" style={{ background: "#1b2540", ...posCol }}>
                    <input aria-label={`Account code for ${dept.name}`} value={dept.code ?? ""} maxLength={30} placeholder="Account code" disabled={locked} onChange={e => edit(x => ({ ...x, departments: x.departments.map(y => (y.id === dept.id ? { ...y, code: e.target.value || null } : y)) }))} style={{ ...field, width: 140, fontFamily: "ui-monospace, monospace" }} />
                  </td>
                  <td colSpan={content.days.length + 3} />
                  <td className="px-2 text-center text-xs font-semibold text-white">{dt.days || ""}</td>
                  <td className="px-2 text-right text-xs font-semibold text-white whitespace-nowrap">{money(dt.total)}</td>
                  <td className="px-2"><button type="button" onClick={() => removeDept(dept.id)} disabled={locked} className="text-xs" style={{ color: "#fca5a5" }} aria-label={`Remove ${dept.name}`}>✕</button></td>
                </tr>,
                ...content.rows.filter(r => r.deptId === dept.id).map(r => {
                  const t = rowTotal.get(r.id)!;
                  const pli = pliOf(r);
                  return (
                    <tr key={r.id} className="border-t"
                      draggable={!locked && gripRow === r.id}
                      onDragStart={e => { setDragRow(r.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", r.id); }}
                      onDragOver={e => { if (!dragRow || dragRowDept !== r.deptId) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (overRow !== r.id) setOverRow(r.id); }}
                      onDragLeave={() => { if (overRow === r.id) setOverRow(null); }}
                      onDrop={e => { e.preventDefault(); dropRow(r.id); }}
                      onDragEnd={() => { setDragRow(null); setOverRow(null); setGripRow(null); }}
                      style={{ borderColor: "var(--psg-card-border)", opacity: dragRow === r.id ? 0.4 : 1, boxShadow: overRow === r.id && dragRow !== r.id ? "inset 0 2px 0 #93c5fd" : undefined }}>
                      <td className="sticky left-0 z-10 px-2 py-1" style={{ background: "var(--psg-card-bg)", ...nameCol }}>
                        <div className="flex items-start gap-1">
                        {!locked && <span aria-hidden title="Drag to move within the department" onMouseDown={() => setGripRow(r.id)} onMouseUp={() => setGripRow(null)} className="cursor-grab select-none text-sm pt-1.5" style={muted}>⠿</span>}
                        <div className="min-w-0 flex-1">
                        <select aria-label={`Who for ${r.position}`} value={r.crewId ?? (r.name ? "typed" : "")} disabled={locked} onChange={e => { const v = e.target.value; setRow(r.id, v === "" ? { crewId: null, name: null } : v === "typed" ? { crewId: null, name: r.name ?? "" } : { crewId: Number(v), name: null }); }} style={field}>
                          <option value="">Not chosen yet</option>
                          <option value="typed">Type a name…</option>
                          {crewList.map(m => <option key={m.id} value={m.id}>{m.name}{m.discipline ? ` · ${m.discipline}` : ""}</option>)}
                          {r.crewId && !crewById.has(r.crewId) && <option value={r.crewId}>{c.crew[String(r.crewId)]?.name ?? "Someone"}</option>}
                        </select>
                        {!r.crewId && r.name !== null && <input aria-label="Name" value={r.name} maxLength={80} disabled={locked} onChange={e => setRow(r.id, { name: e.target.value })} placeholder="Name" style={{ ...field, marginTop: 4 }} />}
                        </div>
                        </div>
                      </td>
                      <td className="sticky z-10 px-2 py-1" style={{ background: "var(--psg-card-bg)", ...posCol }}><input aria-label="Position" list="coster-card-positions" value={r.position} maxLength={80} disabled={locked} onChange={e => setPosition(r, e.target.value)} style={field} /></td>
                      <td className="px-1 py-1 text-center text-xs font-semibold" style={{ color: pli === "yes" ? "#86efac" : pli ? "#fca5a5" : "var(--psg-muted)" }} title={pli === "expires" ? "Their insurance runs out before the last day" : pli === "no" ? "No insurance on their crew record" : undefined}>{pli === "yes" ? "Yes" : pli === "expires" ? "Lapses" : pli === "no" ? "No" : "—"}</td>
                      <td className="px-1 py-1"><input aria-label={`Day rate for ${r.position}`} inputMode="decimal" value={r.rate ?? ""} disabled={locked} onChange={e => setRow(r.id, { rate: e.target.value === "" ? null : (e.target.value as unknown as number) })} style={{ ...field, width: 76, textAlign: "right" }} placeholder="£" /></td>
                      {content.days.map(d => (
                        <td key={d.id} className="px-1 py-1 text-center">
                          <input aria-label={`${r.position}, ${d.label || d.date || "day"}`} inputMode="decimal" value={r.days[d.id] ?? ""} disabled={locked}
                            onChange={e => { const v = e.target.value.trim(); const days = { ...r.days }; if (v === "" || v === "0") delete days[d.id]; else days[d.id] = v as unknown as number; setRow(r.id, { days }); }}
                            onBlur={e => { const v = e.target.value.trim(); if (v && !isNaN(Number(v))) setRow(r.id, { days: { ...r.days, [d.id]: Number(v) } }); }} style={cell} />
                        </td>
                      ))}
                      <td className="px-1"><button type="button" className="text-[11px] whitespace-nowrap" style={muted} onClick={() => fillRow(r)} disabled={locked} title="1 on every dated day">Fill</button></td>
                      <td className="px-2 text-center text-white">{t.days || ""}</td>
                      <td className="px-2 text-right text-white whitespace-nowrap">{t.total ? money(t.total) : "—"}</td>
                      <td className="px-2"><button type="button" disabled={locked} onClick={() => edit(x => ({ ...x, rows: x.rows.filter(y => y.id !== r.id) }))} className="text-xs" style={{ color: "#fca5a5" }} aria-label={`Remove ${r.position}`}>✕</button></td>
                    </tr>
                  );
                }),
                <tr key={`a${dept.id}`}><td className="sticky left-0 px-2 pb-2" style={{ background: "var(--psg-card-bg)" }}><button type="button" disabled={locked} onClick={() => addRow(dept.id)} className="text-xs font-semibold" style={{ color: "#93c5fd" }}>+ Position</button></td><td className="sticky z-10" style={{ background: "var(--psg-card-bg)", ...posCol }} /><td colSpan={content.days.length + 7} /></tr>,
              ];
            })}
            <tr className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
              <td className="sticky left-0 px-2 py-2" style={{ background: "var(--psg-card-bg)" }}><button type="button" disabled={locked} onClick={addDept} className="text-xs font-semibold" style={{ color: "#93c5fd" }}>+ Department</button></td>
              <td className="sticky z-10 px-2 py-2 text-right text-xs font-semibold" style={{ ...muted, background: "var(--psg-card-bg)", ...posCol }}>Each day</td>
              <td colSpan={2} />
              {totals.perDay.map(d => <td key={d.id} className="px-1 py-2 text-center text-[11px]" style={muted}>{d.cost ? <>{money(d.cost)}<br />{d.people} {d.people === 1 ? "person" : "people"}</> : ""}</td>)}
              <td />
              <td className="px-2 py-2 text-center font-bold text-white">{totals.days}</td>
              <td className="px-2 py-2 text-right font-bold text-white whitespace-nowrap">{money(totals.total)}</td>
              <td />
            </tr>
          </tbody>
        </table>
        <datalist id="coster-card-positions">{cardPositions.map(p => <option key={p} value={p} />)}</datalist>
      </div>
      {/* Sideways scrollbar that stays at the bottom of the screen (the grid's own one is hidden) */}
      <div ref={barRef} className="sticky bottom-0 z-20 overflow-x-auto" style={{ height: 14 }}><div style={{ width: barW, height: 1 }} /></div>
      </div>
      <style>{`.coster-grid{scrollbar-width:none}.coster-grid::-webkit-scrollbar{display:none}`}</style>
      <p className="text-xs" style={muted}>Each day: 1 for a full day, 0.5 for half, or more (e.g. 3 for three people on one position). Leave cells blank where nobody&apos;s needed. Contingency rows are just positions. Typing a position from the crew rate card fills in its client charge as a day rate, if the rate is empty. Totals are ex VAT.</p>

      <div style={card} className="p-4 space-y-2">
        <label className="text-sm font-semibold text-white" htmlFor="coster-notes">Notes on the coster</label>
        <textarea id="coster-notes" rows={3} value={content.notes ?? ""} disabled={locked} onChange={e => edit(x => ({ ...x, notes: e.target.value }))} style={field} />
        <p className="text-xs" style={muted}>Printed at the top of the PDF and shown to the producer, e.g. travel and hotel terms.</p>
      </div>

      {c.budgetLines.length > 0 && (
        <div style={card} className="p-4 space-y-2">
          <h2 className="text-sm font-semibold text-white">On the Budget</h2>
          <ul className="text-sm space-y-1">{c.budgetLines.map(l => <li key={l.department} style={l.missing ? muted : undefined}>{l.department}: {l.missing ? "line deleted from the Budget (made again when it's next signed off)" : money(l.budgeted ?? 0)}</li>)}</ul>
          <Link href={`/productions/${productionId}?section=budget`} className="text-xs underline" style={muted}>Open the Budget</Link>
        </div>
      )}
      <div className="flex flex-wrap justify-between gap-3">
        {c.canSaveSetup ? <button type="button" onClick={saveAsSetup} className="text-xs font-semibold" style={{ color: "#93c5fd" }} title="New costers made from the standard setup will start with these departments, account codes, positions and rates (and, if you choose, its day labels and notes)">Save as the standard setup</button> : <span />}
        <button type="button" onClick={remove} className="text-xs font-semibold" style={{ color: "#fca5a5" }}>Delete this coster</button>
      </div>
    </div>
  );
}

function SignOff({ c, panel, setPanel, form, setForm, approvers, act, U }: {
  c: Out; panel: null | "client" | "psg" | "manual" | "changes"; setPanel: (p: null | "client" | "psg" | "manual" | "changes") => void;
  form: { name: string; email: string; approverId: string; agreedBy: string; date: string; note: string }; setForm: (f: { name: string; email: string; approverId: string; agreedBy: string; date: string; note: string }) => void;
  approvers: Approver[]; act: (url: string, method: string, body?: unknown) => Promise<void>; U: string;
}) {
  const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
  async function copy(link: string) {
    const url = `${window.location.origin}${link}`;
    try { await navigator.clipboard.writeText(url); await alertDialog("Link copied. Send it to the producer."); } catch { await alertDialog(url); }
  }
  return (
    <div style={card} className="p-4 space-y-3">
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <div className="text-sm text-white">
          {c.status === "draft" && <>Not sent for sign-off yet. People can be booked from it once it&apos;s signed off.</>}
          {c.status === "sent" && <>Waiting for {c.sentToName ?? "sign-off"}{c.route ? ` (${SIGNOFF_ROUTE[c.route as keyof typeof SIGNOFF_ROUTE].toLowerCase()})` : ""} since {day(c.sentAt)}.</>}
          {c.status === "changes" && <><strong>{c.decidedBy}</strong> asked for changes on {day(c.decidedAt)}{c.decisionNote ? <>: &ldquo;{c.decisionNote}&rdquo;</> : ""}. Change it and send it again.</>}
          {c.status === "signed_off" && <>Signed off by <strong>{c.decidedBy}</strong> on {day(c.decidedAt)}{c.signedTotal != null ? ` at ${money(c.signedTotal)}` : ""}{c.decisionNote ? <> · <span style={muted}>{c.decisionNote}</span></> : ""}.</>}
        </div>
        <div className="flex gap-2 flex-wrap">
          {c.status !== "sent" && c.status !== "signed_off" && <>
            <button type="button" style={btnLine} onClick={() => setPanel("client")}>Send to the producer</button>
            <button type="button" style={btnLine} onClick={() => setPanel("psg")}>Ask someone at PSG</button>
            {c.canRecordAgreed && <button type="button" style={btnLine} onClick={() => setPanel("manual")}>Agreed outside the Hub</button>}
          </>}
          {c.status === "sent" && c.link && <button type="button" style={btnLine} onClick={() => copy(c.link!)}>Copy the producer&apos;s link</button>}
          {c.status === "sent" && <button type="button" style={btnLine} onClick={() => act(`${U}/send`, "DELETE")}>Take it back</button>}
          {c.canDecide && <>
            <button type="button" style={btn} onClick={() => act(`${U}/decide`, "POST", { decision: "approve" })}>Sign it off</button>
            <button type="button" style={btnLine} onClick={() => setPanel("changes")}>Ask for changes</button>
          </>}
        </div>
      </div>
      {panel === "client" && (
        <form className="flex flex-wrap gap-2 items-end" onSubmit={e => { e.preventDefault(); act(`${U}/send`, "POST", { route: "client", name: form.name, email: form.email }); }}>
          <div className="min-w-[180px]"><label className="text-xs" style={muted} htmlFor="p-name">Producer&apos;s name</label><input id="p-name" style={field} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
          <div className="min-w-[220px] flex-1"><label className="text-xs" style={muted} htmlFor="p-email">Their email</label><input id="p-email" type="email" style={field} value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></div>
          <button type="submit" style={btn}>Email it</button><button type="button" style={btnLine} onClick={() => setPanel(null)}>Cancel</button>
          <p className="w-full text-xs" style={muted}>They get a private link to see the coster and sign it off or ask for changes. No login needed.</p>
        </form>
      )}
      {panel === "psg" && (
        <form className="flex flex-wrap gap-2 items-end" onSubmit={e => { e.preventDefault(); act(`${U}/send`, "POST", { route: "psg", approverId: Number(form.approverId) }); }}>
          <div className="min-w-[220px]"><label className="text-xs" style={muted} htmlFor="p-appr">Who signs it off</label>
            <select id="p-appr" style={field} value={form.approverId} onChange={e => setForm({ ...form, approverId: e.target.value })}><option value="">Pick someone</option>{approvers.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
          <button type="submit" style={btn}>Send</button><button type="button" style={btnLine} onClick={() => setPanel(null)}>Cancel</button>
        </form>
      )}
      {panel === "manual" && (
        <form className="flex flex-wrap gap-2 items-end" onSubmit={e => { e.preventDefault(); act(`${U}/signoff`, "POST", { agreedBy: form.agreedBy, date: form.date, note: form.note }); }}>
          <div className="min-w-[180px]"><label className="text-xs" style={muted} htmlFor="m-by">Who agreed it</label><input id="m-by" style={field} value={form.agreedBy} onChange={e => setForm({ ...form, agreedBy: e.target.value })} /></div>
          <div><label className="text-xs" style={muted} htmlFor="m-date">When</label><input id="m-date" type="date" style={field} value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></div>
          <div className="min-w-[220px] flex-1"><label className="text-xs" style={muted} htmlFor="m-note">How (optional)</label><input id="m-note" style={field} maxLength={900} placeholder="e.g. by email" value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} /></div>
          <button type="submit" style={btn}>Mark signed off</button><button type="button" style={btnLine} onClick={() => setPanel(null)}>Cancel</button>
        </form>
      )}
      {panel === "changes" && (
        <form className="flex flex-wrap gap-2 items-end" onSubmit={e => { e.preventDefault(); act(`${U}/decide`, "POST", { decision: "changes", note: form.note }); }}>
          <div className="min-w-[260px] flex-1"><label className="text-xs" style={muted} htmlFor="c-note">What needs changing</label><input id="c-note" style={field} maxLength={1000} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} /></div>
          <button type="submit" style={btn}>Send back</button><button type="button" style={btnLine} onClick={() => setPanel(null)}>Cancel</button>
        </form>
      )}
    </div>
  );
}
