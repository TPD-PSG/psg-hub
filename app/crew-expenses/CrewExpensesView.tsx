"use client";
// Crew expenses (stage 2, 6 Dec 2026): what crew have sent from their booking links, grouped by job
// number (the Flex number while Flex is in use, else the Hub's), for Crewing or Finance to approve,
// query (crew see the question) or reject. Staff can add one for someone, e.g. from their invoice.
import { useCallback, useEffect, useState, useRef } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import { downloadExpenseSheetPDF } from "@/lib/crewExpenseSheetPdf";

type Claim = {
  id: number; crew: string; kind: string; kindLabel: string; description: string; shift: string | null; date: string | null;
  miles: number | null; returnTrip: boolean; mileRate: number | null; amount: number; receipt: boolean; receiptName: string | null;
  status: string; statusLabel: string; checkNote: string | null; checkedBy: string | null; checkedAt: string | null;
  source: string; addedBy: string | null; sentAt: string; flexNumber: string | null; project: string | null; for: string | null;
  job: { role: string; date: string } | null;
  onBill: { kind: "hire" | "invoice"; label: string; link: string | null } | null; crewInvoice: string | null;
  fromPlace: string | null; toPlace: string | null;
  fromCode?: string | null; toCode?: string | null; fromPostcode?: string | null; toPostcode?: string | null;
};
type Group = { project: string | null; for: string | null; items: Claim[]; waiting: number; approved: number; recharge: number; toBill: number };
type Data = { groups: Group[]; rates: { mileRate: number; rechargePct: number }; canEditRates: boolean; counts: Record<string, number> };

const SHOWS = [["waiting", "Waiting"], ["queried", "Queried"], ["approved", "Approved"], ["rejected", "Rejected"], ["all", "All"]] as const;
const inp = "w-full rounded px-2.5 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const TONE: Record<string, string> = { submitted: "#93c5fd", approved: "#4ade80", queried: "#fbbf24", rejected: "#f87171" };
const btn = "px-3 py-1.5 rounded text-xs font-semibold border";
const sbtn = "px-2 py-0.5 rounded text-xs font-semibold border"; // small, on each claim

export default function CrewExpensesView({ addCrewId = null }: { addCrewId?: number | null }) {
  const [show, setShow] = useState<(typeof SHOWS)[number][0]>("waiting");
  // Each job's claims fold away to its top section (11 Dec 2026): folded to start with except on Waiting and Queried
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const startOpen = show === "waiting" || show === "queried";
  const keyOf = (g: { project: string | null }) => `${show}:${g.project ?? "none"}`;
  const isOpen = (g: { project: string | null }) => opened[keyOf(g)] ?? startOpen;
  const [q, setQ] = useState("");
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState(addCrewId != null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/crew-expenses?show=${show}${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ""}`).catch(() => null);
    const d = await r?.json().catch(() => null);
    if (!r?.ok) { setErr(d?.error ?? "Couldn't load crew expenses."); return; }
    setErr(""); setData(d);
  }, [show, q]);
  useEffect(() => { const t = setTimeout(() => void load(), q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Crew expenses</h1>
          <p className="text-sm" style={muted}>Train fares, mileage and other costs crew send from their booking links. Check each one; approved ones go on the client&apos;s expenses sheet for that job number.</p>
        </div>
        <button type="button" onClick={() => setAdding(a => !a)} className={btn} style={{ borderColor: "var(--psg-blue)", color: "#fff", backgroundColor: adding ? "transparent" : "var(--psg-blue)" }}>{adding ? "Close" : "Add an expense"}</button>
      </div>

      {adding && <AddExpense rate={data?.rates.mileRate ?? 0.55} crewId={addCrewId} onAdded={() => { setAdding(false); setShow("approved"); void load(); }} />}

      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Which claims" className="flex flex-wrap gap-1">
          {SHOWS.map(([k, l]) => {
            const n = k === "waiting" ? data?.counts.submitted : k === "all" ? undefined : data?.counts[k];
            return (
              <button key={k} role="tab" type="button" aria-selected={show === k} onClick={() => setShow(k)} className="px-3 py-1 rounded text-xs"
                style={{ backgroundColor: show === k ? "rgba(91,141,239,0.2)" : "transparent", color: show === k ? "#fff" : "var(--psg-muted)" }}>
                {l}{n ? ` (${n})` : ""}
              </button>
            );
          })}
        </div>
        <label className="ml-auto w-full sm:w-64"><span className="sr-only">Search crew expenses</span>
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, job number or show" className={inp} style={inpStyle} /></label>
      </div>
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      {data && !data.groups.length && <p className="text-sm rounded-lg border p-4" style={{ ...card, ...muted }}>{show === "waiting" ? "Nothing waiting to be checked." : "Nothing here."}</p>}

      {!!data?.groups.length && (
        <div className="flex justify-end gap-3 text-xs">
          <button type="button" className="underline" style={muted} onClick={() => setOpened(o => ({ ...o, ...Object.fromEntries(data.groups.map(g => [keyOf(g), true])) }))}>Show all claims</button>
          <button type="button" className="underline" style={muted} onClick={() => setOpened(o => ({ ...o, ...Object.fromEntries(data.groups.map(g => [keyOf(g), false])) }))}>Fold them all</button>
        </div>
      )}
      {data?.groups.map(g => (
        <section key={g.project ?? "none"} className="rounded-lg border" style={card} aria-label={`Job ${g.project ?? "with no number"}`}>
          <header className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
            <h2 className="font-semibold text-white">
              <button type="button" aria-expanded={isOpen(g)} onClick={() => setOpened(o => ({ ...o, [keyOf(g)]: !isOpen(g) }))} className="text-left">
                <span aria-hidden className="inline-block w-4 text-xs" style={muted}>{isOpen(g) ? "▾" : "▸"}</span>{g.project ?? "No job number yet"}{g.for && <span className="font-normal text-sm" style={muted}> · {g.for}</span>}
                <span className="font-normal text-xs" style={muted}> · {g.items.length} claim{g.items.length === 1 ? "" : "s"}{isOpen(g) ? "" : " (show)"}</span>
              </button>
            </h2>
            <span className="text-xs" style={muted}>Approved {fmtMoney(g.approved)} · recharge {fmtMoney(g.recharge)} (+{data.rates.rechargePct}%)</span>
          </header>
          <GroupActions g={g} pct={data.rates.rechargePct} onDone={load} />
          {isOpen(g) && <>
            {!g.project && <p className="px-4 pt-3 text-xs" style={muted}>Give these a job number (below, or the Flex job no. on the hire or crew job) so they can go on a sheet.</p>}
            <SortableClaims key={g.items.map(c => c.id).join(",")} items={g.items} onChanged={load} />
          </>}
          {!isOpen(g) && <div className="pb-3" />}
        </section>
      ))}

      {data && <Rates rates={data.rates} canEdit={data.canEditRates} onSaved={load} />}
    </div>
  );
}

/** Stage 3: the job's expenses sheet as a PDF, and putting the approved claims on the client's bill. */
function GroupActions({ g, pct, onDone }: { g: Group; pct: number; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const approved = g.items.filter(i => i.status === "approved");
  if (!approved.length) return null;
  async function bill() {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/crew-expenses/recharge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project: g.project }) }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setBusy(false);
    if (!r?.ok) return setMsg({ ok: false, text: d?.error ?? "That didn't work. Try again." });
    const parts = [d.onHire ? `${d.onHire} added to ${d.hires.join(", ")} as travel and stay, charged to the client` : null, d.invoice ? `a draft sales invoice for ${fmtMoney(d.invoice.netAmount)} + VAT is in Finance to check and send` : null].filter(Boolean);
    setMsg({ ok: true, text: `Done: ${parts.join("; ")}.` });
    onDone();
  }
  return (
    <div className="px-4 pt-3 flex flex-wrap gap-2 items-center">
      <button type="button" onClick={() => void downloadExpenseSheetPDF({ project: g.project, for: g.for, items: approved }, pct)} className="text-xs px-3 py-1.5 rounded border text-white" style={{ borderColor: "var(--psg-card-border)" }}>Expenses sheet (PDF)</button>
      {g.toBill > 0 && <button type="button" disabled={busy} onClick={() => void bill()} className="text-xs px-3 py-1.5 rounded text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Adding…" : `Put ${g.toBill} on the client's bill (+${pct}%)`}</button>}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-xs ${msg.ok ? "" : "text-red-400"}`} style={msg.ok ? { color: "#86efac" } : undefined}>{msg.text}</p>}
    </div>
  );
}

// Drag the claims into order (12 Dec 2026), by the ⠿ handle, or with the arrow keys on it. The order is
// saved and used for the expenses sheet too.
function SortableClaims({ items, onChanged }: { items: Claim[]; onChanged: () => void }) {
  const [order, setOrderState] = useState(() => items.map(c => c.id));
  const latest = useRef(order); // the order as it is right now, for the drop
  const setOrder = (f: number[] | ((o: number[]) => number[])) => setOrderState(o => { const n = typeof f === "function" ? f(o) : f; latest.current = n; return n; });
  const saved = useRef(false);
  const [grab, setGrab] = useState<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const byId = new Map(items.map(c => [c.id, c]));
  const before = items.map(c => c.id).join(",");
  async function save(next: number[]) {
    if (next.join(",") === before) return;
    setErr("");
    const r = await fetch("/api/crew-expenses/order", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: next }) }).catch(() => null);
    if (!r?.ok) { setErr((await r?.json().catch(() => null))?.error ?? "Couldn't save the order. Try again."); setOrder(items.map(c => c.id)); return; }
    onChanged();
  }
  const moveTo = (list: number[], id: number, to: number) => { const n = list.filter(x => x !== id); n.splice(Math.max(0, Math.min(to, n.length)), 0, id); return n; };
  return (
    <>
      {err && <p role="alert" className="px-4 pt-2 text-xs" style={{ color: "#f87171" }}>{err}</p>}
      <ul className="divide-y" style={{ borderColor: "var(--psg-card-border)" }}>
        {order.map((id, i) => { const c = byId.get(id); if (!c) return null; return (
          <ClaimRow key={id} c={c} onChanged={onChanged} dragging={dragging === id}
            li={{
              draggable: grab === id,
              onDragStart: e => { saved.current = false; setDragging(id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(id)); },
              onDragOver: e => { if (dragging == null) return; e.preventDefault(); if (dragging !== id) setOrder(o => moveTo(o, dragging, o.indexOf(id))); },
              // Dropped on a claim: it goes where that claim is
              onDrop: e => { e.preventDefault(); const from = Number(e.dataTransfer.getData("text/plain")) || dragging; if (from == null) return;
                const next = from === id ? latest.current : moveTo(latest.current, from, latest.current.indexOf(id)); setOrder(next); saved.current = true; setDragging(null); setGrab(null); void save(next); },
              onDragEnd: () => { setDragging(null); setGrab(null); if (!saved.current) void save(latest.current); },
            }}
            handle={<button type="button" aria-label={`Move ${c.crew}'s ${c.kindLabel.toLowerCase()} (drag, or use the arrow keys)`} title="Drag to put in order"
              onMouseDown={() => setGrab(id)} onMouseUp={() => setGrab(null)} onTouchStart={() => setGrab(id)}
              onKeyDown={e => { if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return; e.preventDefault(); const next = moveTo(order, id, i + (e.key === "ArrowUp" ? -1 : 1)); setOrder(next); void save(next); }}
              className="mr-2 cursor-grab select-none text-base leading-none align-middle" style={muted}>⠿</button>} />
        ); })}
      </ul>
    </>
  );
}

function ClaimRow({ c, onChanged, handle, li, dragging = false }: { c: Claim; onChanged: () => void; handle?: React.ReactNode; li?: React.LiHTMLAttributes<HTMLLIElement>; dragging?: boolean }) {
  const [mode, setMode] = useState<null | "queried" | "rejected" | "number" | "shift" | "postcodes">(null);
  const [pcs, setPcs] = useState({ from: "", to: "" });
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function patch(body: Record<string, unknown>) {
    setBusy(true); setErr("");
    const r = await fetch(`/api/crew-expenses/${c.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setBusy(false);
    if (!r?.ok) return setErr(d?.error ?? "Couldn't save. Try again.");
    setMode(null); setNote(""); onChanged();
  }
  async function remove() {
    setBusy(true);
    const r = await fetch(`/api/crew-expenses/${c.id}`, { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (r?.ok) onChanged(); else setErr("Couldn't remove it.");
  }

  return (
    <li {...li} className="px-4 py-2 space-y-1.5" style={{ borderColor: "var(--psg-card-border)", opacity: dragging ? 0.4 : 1 }}>
      <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-white">{handle}<span className="font-semibold">{c.crew}</span> · {c.kindLabel}: {c.description.toLowerCase().startsWith(`${c.kindLabel.toLowerCase()}:`) ? c.description.slice(c.kindLabel.length + 1).trim() : c.description}</p>
          {/* One line of detail (11 Dec 2026, to take less room): route, shift, dates, rate, who added it, paid on, checked by */}
          <p className="text-xs" style={muted}>
            {[
              c.kind === "mileage" && (c.fromPlace || c.toPlace) ? `${c.fromPlace ?? "?"}${c.fromCode ? ` (${c.fromCode})` : ""} to ${c.toPlace ?? "?"}${c.toCode ? ` (${c.toCode})` : ""}${c.miles ? `, ${c.miles} miles${c.returnTrip ? " each way" : ""}` : ""}` : null,
              c.shift, c.date ? fmtDate(c.date) : null, c.job ? `${c.job.role}, ${fmtDate(c.job.date)}` : null,
              c.kind === "mileage" && c.mileRate ? `${Math.round(c.mileRate * 100)}p a mile` : null,
              c.source !== "crew" ? `added by ${c.addedBy ?? "staff"}${c.source === "invoice" ? " from their invoice" : ""}` : null,
              c.checkedBy && c.status !== "submitted" ? `${c.statusLabel.toLowerCase()} by ${c.checkedBy}${c.checkedAt ? `, ${fmtDate(c.checkedAt)}` : ""}` : null,
            ].filter(Boolean).join(" · ")}
            {(c.onBill || c.crewInvoice) && (
              <span style={{ color: "#86efac" }}>
                {" · "}{c.onBill && (c.onBill.link ? <a href={c.onBill.link} className="underline">{c.onBill.label}</a> : c.onBill.label)}
                {c.onBill && c.crewInvoice ? " · " : ""}{c.crewInvoice}
              </span>
            )}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-sm font-semibold text-white">{fmtMoney(c.amount)}</p>
          <p className="text-xs" style={{ color: TONE[c.status] }}>{c.statusLabel}</p>
        </div>
      </div>
      {c.checkNote && <p className="text-xs rounded px-2 py-1" style={{ backgroundColor: "rgba(251,191,36,0.1)", color: "#fde68a" }}>{c.status === "queried" ? "Asked: " : "Reason: "}{c.checkNote}</p>}
      <div className="flex flex-wrap gap-1.5 items-center">
        {c.receipt ? <a href={`/api/crew-expenses/${c.id}/receipt`} target="_blank" rel="noreferrer" className="text-xs underline" style={{ color: "#93c5fd" }}>Receipt</a>
          : c.kind !== "mileage" && <span className="text-xs text-red-300">No receipt</span>}
        {c.status !== "approved" && <button type="button" disabled={busy} onClick={() => patch({ status: "approved" })} className={sbtn} style={{ borderColor: "#16a34a", color: "#bbf7d0" }}>Approve</button>}
        {c.status !== "queried" && <button type="button" disabled={busy} onClick={() => setMode("queried")} className={sbtn} style={{ borderColor: "#d97706", color: "#fde68a" }}>Query</button>}
        {c.status !== "rejected" && <button type="button" disabled={busy} onClick={() => setMode("rejected")} className={sbtn} style={{ borderColor: "#dc2626", color: "#fecaca" }}>Reject</button>}
        <button type="button" disabled={busy} onClick={() => { setMode("number"); setNote(c.flexNumber ?? ""); }} className={sbtn} style={{ ...muted, borderColor: "var(--psg-card-border)" }}>Job number</button>
        <button type="button" disabled={busy} onClick={() => { setMode("shift"); setNote(c.shift ?? ""); }} className={sbtn} style={{ ...muted, borderColor: "var(--psg-card-border)" }}>Shift</button>
        {c.kind === "mileage" && <button type="button" disabled={busy} onClick={() => { setMode("postcodes"); setPcs({ from: c.fromPostcode ?? "", to: c.toPostcode ?? "" }); }} className={sbtn} style={{ ...muted, borderColor: "var(--psg-card-border)" }}>Postcodes</button>}
        {c.source !== "crew" && <button type="button" disabled={busy} onClick={remove} className={sbtn} style={{ ...muted, borderColor: "var(--psg-card-border)" }}>Remove</button>}
      </div>
      {mode === "postcodes" && (
        <form className="flex flex-wrap gap-2 items-end" onSubmit={e => { e.preventDefault(); void patch({ fromPostcode: pcs.from, toPostcode: pcs.to }); }}>
          <label className="min-w-36 flex-1">
            <span className="block text-xs mb-1" style={muted}>{c.fromPlace ?? "From"} postcode</span>
            <input autoFocus value={pcs.from} maxLength={10} onChange={e => setPcs({ ...pcs, from: e.target.value })} className={inp} style={inpStyle} placeholder={c.fromCode ? `${c.fromCode} (found)` : "e.g. SW19"} />
          </label>
          <label className="min-w-36 flex-1">
            <span className="block text-xs mb-1" style={muted}>{c.toPlace ?? "To"} postcode</span>
            <input value={pcs.to} maxLength={10} onChange={e => setPcs({ ...pcs, to: e.target.value })} className={inp} style={inpStyle} placeholder={c.toCode ? `${c.toCode} (found)` : "e.g. YO1"} />
          </label>
          <button type="submit" disabled={busy} className={btn} style={{ borderColor: "var(--psg-blue)", color: "#fff" }}>Save</button>
          <button type="button" onClick={() => { setMode(null); setErr(""); }} className={btn} style={{ ...muted, borderColor: "var(--psg-card-border)" }}>Cancel</button>
          <p className="w-full text-xs m-0" style={muted}>Leave a box empty to use their home postcode (for Home) or the booking&apos;s venue.</p>
        </form>
      )}
      {mode && mode !== "postcodes" && (
        <form className="flex flex-wrap gap-2 items-end" onSubmit={e => { e.preventDefault(); void patch(mode === "number" ? { flexNumber: note } : mode === "shift" ? { shift: note } : { status: mode, note }); }}>
          <label className="flex-1 min-w-48">
            <span className="block text-xs mb-1" style={muted}>{mode === "queried" ? "Your question (crew see it)" : mode === "rejected" ? "Why (crew see it)" : mode === "shift" ? "Shift (on the expenses sheet)" : "Job number for this claim (blank = its booking's)"}</span>
            <input autoFocus value={note} maxLength={mode === "number" ? 20 : mode === "shift" ? 80 : 500} onChange={e => setNote(e.target.value)} className={inp} style={inpStyle} placeholder={mode === "number" ? "e.g. 26-3300" : mode === "shift" ? "e.g. Load in" : ""} />
          </label>
          <button type="submit" disabled={busy} className={btn} style={{ borderColor: "var(--psg-blue)", color: "#fff" }}>Save</button>
          <button type="button" onClick={() => { setMode(null); setErr(""); }} className={btn} style={{ ...muted, borderColor: "var(--psg-card-border)" }}>Cancel</button>
        </form>
      )}
      {err && <p role="alert" className="text-xs text-red-400">{err}</p>}
    </li>
  );
}

function readFile(f: File): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(f); });
}

function AddExpense({ rate, crewId, onAdded }: { rate: number; crewId?: number | null; onAdded: () => void }) {
  const [crewQ, setCrewQ] = useState("");
  const [found, setFound] = useState<{ id: number; name: string; discipline: string }[]>([]);
  const [crew, setCrew] = useState<{ id: number; name: string } | null>(null);
  const [bookings, setBookings] = useState<{ id: number; label: string; project: string | null }[]>([]);
  const [offerId, setOfferId] = useState("");
  // The job, from a list (12 Dec 2026): "hire:<id>", "show:<id>", "other" (type the number) or ""
  const [jobs, setJobs] = useState<{ hires: { id: number; project: string | null; label: string; crew: boolean }[]; shows: { id: number; project: string; label: string }[] } | null>(null);
  const [job, setJob] = useState("");
  const [f, setF] = useState({ kind: "train", description: "", amount: "", fromPlace: "", toPlace: "", miles: "", returnTrip: true, shift: "", date: "", flexNumber: "", fromInvoice: true });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  // Opened from an emailed invoice: that person is already chosen
  useEffect(() => {
    if (!crewId) return;
    fetch(`/api/crew-expenses/crew?id=${crewId}`).then(r => r.ok ? r.json() : []).then((l: { id: number; name: string }[]) => { if (l[0]) setCrew(l[0]); }).catch(() => null);
  }, [crewId]);
  useEffect(() => {
    if (crew || crewQ.trim().length < 2) return;
    const t = setTimeout(() => { fetch(`/api/crew-expenses/crew?q=${encodeURIComponent(crewQ.trim())}`).then(r => r.ok ? r.json() : []).then(setFound).catch(() => setFound([])); }, 200);
    return () => clearTimeout(t);
  }, [crewQ, crew]);
  useEffect(() => {
    fetch("/api/crew-expenses/jobs").then(r => r.ok ? r.json() : null).then(setJobs).catch(() => setJobs(null));
  }, []);
  useEffect(() => {
    if (!crew) return;
    fetch(`/api/crew-expenses/bookings?crewId=${crew.id}`).then(r => r.ok ? r.json() : []).then(setBookings).catch(() => setBookings([]));
  }, [crew]);

  const miles = Number(f.miles);
  const mileTotal = f.kind === "mileage" && miles > 0 ? Math.round(miles * (f.returnTrip ? 2 : 1) * rate * 100) / 100 : null;

  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    if (!crew) return setErr("Choose who it's for");
    if (file && file.size > 8 * 1024 * 1024) return setErr("That receipt is too big (8 MB at most)");
    setBusy(true);
    let r: Response | null = null;
    try {
      const receipt = file ? { name: file.name, dataUrl: await readFile(file) } : null;
      r = await fetch("/api/crew-expenses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, flexNumber: offerId || job === "other" || !jobs ? f.flexNumber : "", hireId: !offerId && job.startsWith("hire:") ? Number(job.slice(5)) : null, productionId: !offerId && job.startsWith("show:") ? Number(job.slice(5)) : null, crewId: crew.id, offerId: offerId || null, source: f.fromInvoice ? "invoice" : "staff", receipt }) });
    } catch { /* shown below */ }
    const d = await r?.json().catch(() => null);
    setBusy(false);
    if (!r?.ok) return setErr(d?.error ?? "Couldn't reach the Hub. Try again.");
    onAdded();
  }

  const lbl = "block text-xs mb-1";
  return (
    <form onSubmit={save} className="rounded-lg border p-4 grid gap-3 sm:grid-cols-2" style={card} aria-label="Add a crew expense">
      <div className="sm:col-span-2">
        <label className={lbl} style={muted} htmlFor="ae-crew">Who</label>
        {crew ? (
          <p className="text-sm text-white">{crew.name} <button type="button" onClick={() => { setCrew(null); setOfferId(""); setBookings([]); setFound([]); }} className="text-xs underline ml-2" style={muted}>Change</button></p>
        ) : (
          <>
            <input id="ae-crew" value={crewQ} onChange={e => setCrewQ(e.target.value)} placeholder="Start typing their name" className={inp} style={inpStyle} autoComplete="off" />
            {crewQ.trim().length >= 2 && found.length > 0 && <ul className="mt-1 rounded border max-h-48 overflow-auto" style={card}>{found.map(c => <li key={c.id}><button type="button" onClick={() => setCrew(c)} className="w-full text-left px-3 py-1.5 text-sm text-white hover:bg-white/5">{c.name} <span className="text-xs" style={muted}>{c.discipline}</span></button></li>)}</ul>}
          </>
        )}
      </div>
      {crew && (
        <div className="sm:col-span-2">
          <label className={lbl} style={muted} htmlFor="ae-booking">Their booking</label>
          <select id="ae-booking" value={offerId} onChange={e => setOfferId(e.target.value)} className={inp} style={inpStyle}>
            <option value="">Not booked through the Hub (give the job number)</option>
            {bookings.map(b => <option key={b.id} value={b.id}>{b.label}{b.project ? ` · ${b.project}` : ""}</option>)}
          </select>
        </div>
      )}
      {!offerId && jobs && (
        <div className="sm:col-span-2"><label className={lbl} style={muted} htmlFor="ae-job">Job</label>
          <select id="ae-job" value={job} onChange={e => setJob(e.target.value)} className={inp} style={inpStyle}>
            <option value="">Choose the job</option>
            {jobs.hires.some(h => h.crew) && <optgroup label="Crew jobs">{jobs.hires.filter(h => h.crew).map(h => <option key={h.id} value={`hire:${h.id}`}>{h.project} · {h.label}</option>)}</optgroup>}
            {jobs.hires.some(h => !h.crew) && <optgroup label="Hires">{jobs.hires.filter(h => !h.crew).map(h => <option key={h.id} value={`hire:${h.id}`}>{h.project} · {h.label}</option>)}</optgroup>}
            {jobs.shows.length > 0 && <optgroup label="Shows">{jobs.shows.map(p => <option key={p.id} value={`show:${p.id}`}>{p.project} · {p.label}</option>)}</optgroup>}
            <option value="other">Not listed: type the job number</option>
          </select></div>
      )}
      {(offerId || job === "other" || !jobs) && <div><label className={lbl} style={muted} htmlFor="ae-flex">Job number{offerId ? " (blank = the booking's)" : ""}</label><input id="ae-flex" value={f.flexNumber} maxLength={20} onChange={e => setF({ ...f, flexNumber: e.target.value })} placeholder="e.g. 26-3300" className={inp} style={inpStyle} /></div>}
      <div><label className={lbl} style={muted} htmlFor="ae-kind">What</label>
        <select id="ae-kind" value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })} className={inp} style={inpStyle}><option value="train">Train</option><option value="mileage">Mileage</option><option value="other">Other expense</option></select></div>
      {f.kind === "mileage" ? (
        <>
          <div><label className={lbl} style={muted} htmlFor="ae-from">From</label><input id="ae-from" value={f.fromPlace} onChange={e => setF({ ...f, fromPlace: e.target.value })} className={inp} style={inpStyle} /></div>
          <div><label className={lbl} style={muted} htmlFor="ae-to">To</label><input id="ae-to" value={f.toPlace} onChange={e => setF({ ...f, toPlace: e.target.value })} className={inp} style={inpStyle} /></div>
          <div><label className={lbl} style={muted} htmlFor="ae-miles">Miles, one way</label><input id="ae-miles" inputMode="decimal" value={f.miles} onChange={e => setF({ ...f, miles: e.target.value })} className={inp} style={inpStyle} /></div>
          <div className="flex items-end gap-3 text-sm text-white"><label className="flex items-center gap-2"><input type="checkbox" checked={f.returnTrip} onChange={e => setF({ ...f, returnTrip: e.target.checked })} /> Return</label>
            <span style={muted}>{mileTotal != null ? `= ${fmtMoney(mileTotal)} at ${Math.round(rate * 100)}p` : ""}</span></div>
        </>
      ) : (
        <>
          <div><label className={lbl} style={muted} htmlFor="ae-desc">{f.kind === "train" ? "From and to" : "What for"}</label><input id="ae-desc" value={f.description} maxLength={200} onChange={e => setF({ ...f, description: e.target.value })} className={inp} style={inpStyle} /></div>
          <div><label className={lbl} style={muted} htmlFor="ae-amt">Amount (£)</label><input id="ae-amt" inputMode="decimal" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} className={inp} style={inpStyle} /></div>
        </>
      )}
      <div><label className={lbl} style={muted} htmlFor="ae-shift">Shift (optional)</label><input id="ae-shift" value={f.shift} maxLength={80} onChange={e => setF({ ...f, shift: e.target.value })} placeholder="e.g. Load in" className={inp} style={inpStyle} /></div>
      <div><label className={lbl} style={muted} htmlFor="ae-date">Date (optional)</label><input id="ae-date" type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} className={inp} style={inpStyle} /></div>
      <div className="sm:col-span-2"><label className={lbl} style={muted} htmlFor="ae-file">Receipt{f.kind === "mileage" ? " (optional)" : ""}: photo or PDF</label><input id="ae-file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e => setFile(e.target.files?.[0] ?? null)} className="text-sm text-white max-w-full" /></div>
      <label className="sm:col-span-2 flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={f.fromInvoice} onChange={e => setF({ ...f, fromInvoice: e.target.checked })} /> It was on their invoice</label>
      {err && <p role="alert" className="sm:col-span-2 text-sm text-red-400">{err}</p>}
      <div className="sm:col-span-2 flex gap-2 items-center">
        <button type="submit" disabled={busy} className={btn} style={{ borderColor: "var(--psg-blue)", color: "#fff", backgroundColor: "var(--psg-blue)" }}>{busy ? "Adding…" : "Add, approved"}</button>
        <span className="text-xs" style={muted}>You&apos;re checking it as you add it, so it goes straight in as approved.</span>
      </div>
    </form>
  );
}

function Rates({ rates, canEdit, onSaved }: { rates: Data["rates"]; canEdit: boolean; onSaved: () => void }) {
  const [edit, setEdit] = useState<{ mileRate: string; rechargePct: string } | null>(null);
  const [err, setErr] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    const r = await fetch("/api/crew-expenses/rates", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mileRate: Number(edit!.mileRate) / 100, rechargePct: edit!.rechargePct }) }).catch(() => null);
    const d = await r?.json().catch(() => null);
    if (!r?.ok) return setErr(d?.error ?? "Couldn't save the rates.");
    setEdit(null); onSaved();
  }
  return (
    <section className="rounded-lg border px-4 py-3 text-sm" style={card} aria-label="Rates">
      {!edit ? (
        <p style={muted}>Mileage is paid at <span className="text-white">{Math.round(rates.mileRate * 1000) / 10}p a mile</span>; clients are recharged the total <span className="text-white">plus {rates.rechargePct}%</span>.
          {canEdit && <button type="button" onClick={() => setEdit({ mileRate: String(Math.round(rates.mileRate * 1000) / 10), rechargePct: String(rates.rechargePct) })} className="ml-2 underline text-xs">Change</button>}</p>
      ) : (
        <form onSubmit={save} className="flex flex-wrap gap-3 items-end">
          <label><span className="block text-xs mb-1" style={muted}>Pence a mile</span><input inputMode="decimal" value={edit.mileRate} onChange={e => setEdit({ ...edit, mileRate: e.target.value })} className={inp + " w-28"} style={inpStyle} /></label>
          <label><span className="block text-xs mb-1" style={muted}>Recharge %</span><input inputMode="decimal" value={edit.rechargePct} onChange={e => setEdit({ ...edit, rechargePct: e.target.value })} className={inp + " w-28"} style={inpStyle} /></label>
          <button type="submit" className={btn} style={{ borderColor: "var(--psg-blue)", color: "#fff" }}>Save</button>
          <button type="button" onClick={() => setEdit(null)} className={btn} style={{ ...muted, borderColor: "var(--psg-card-border)" }}>Cancel</button>
          <span className="text-xs w-full" style={muted}>New claims use the new mileage rate; claims already sent keep theirs.</span>
          {err && <p role="alert" className="text-xs text-red-400 w-full">{err}</p>}
        </form>
      )}
    </section>
  );
}
