"use client";

// The resource planner (resource planning, Dec 2026): a row for each PSG staff member and each
// freelancer booked in the weeks shown, with a bar for each show, hire or crew job they're on and
// their holidays. Red days are clashes: two jobs at once, or work on a day off. Rules in lib/planner.
import { useMemo, useState } from "react";
import { layoutRow, clashWords, type PlanItem } from "@/lib/planner";
import { BANK_HOLIDAYS } from "@/lib/leave";

type Row = { key: string; name: string; sub: string | null; companyId: number | null; crew: boolean; items: PlanItem[] };
export type PlanData = { days: string[]; weeks: number; today: string;
  staff: { id: number; name: string; color: string | null; company: { id: number; name: string } | null; items: PlanItem[] }[];
  crew: { id: number; name: string; sub: string; items: PlanItem[] }[] };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const inp: React.CSSProperties = { padding: "6px 8px", border: "1px solid var(--psg-card-border)", borderRadius: 6, fontSize: 13, color: "#fff", backgroundColor: "rgba(255,255,255,0.04)" };
const KIND_COLOR = { show: "#3b82f6", hire: "#f59e0b", crew: "#a78bfa", leave: "#34d399" } as const;
const KIND_WORD = { show: "Show", hire: "Hire", crew: "Crew job", leave: "Leave" } as const;
const NAME_W = 210, DAY_W = 34, LANE_H = 24;
// "Production Solutions Group Limited" → "Production Solutions Group"; "tws" → "TWS". Full name stays in the tooltip.
const shortSub = (s: string) => { const t = s.replace(/\s+(limited|ltd\.?)$/i, "").trim(); return /^[a-z]{2,4}$/.test(t) ? t.toUpperCase() : t; };
const hex = (c: string | null | undefined, k: PlanItem["kind"]) => (c && /^#[0-9a-f]{6}$/i.test(c) && k !== "leave" ? c : KIND_COLOR[k]);
const dayNum = (d: string) => Number(d.slice(8, 10));
const wd = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
const longDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export default function PlannerView({ initial }: { initial: PlanData }) {
  const [d, setD] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState<"all" | "staff" | "crew">("all");
  const [company, setCompany] = useState("");
  const [q, setQ] = useState("");
  const [onlyClash, setOnlyClash] = useState(false);
  // What a tapped clash or bar says, for phones and keyboards where there's no hover (round 4 audit)
  const [note, setNote] = useState<string | null>(null);

  async function load(from: string, weeks = d.weeks) {
    setBusy(true); setNote(null);
    // Always comes back, even offline (round 4 audit)
    try {
      const r = await fetch(`/api/planner?from=${from}&weeks=${weeks}`);
      if (r.ok) setD(await r.json());
      else setNote("Couldn't load those weeks. Try again.");
    } catch { setNote("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  const rows = useMemo(() => {
    const all: Row[] = [
      ...d.staff.map(s => ({ key: `u${s.id}`, name: s.name, sub: s.company?.name ?? null, companyId: s.company?.id ?? null, crew: false, items: s.items })),
      ...d.crew.map(c => ({ key: `c${c.id}`, name: c.name, sub: c.sub || null, companyId: null, crew: true, items: c.items })),
    ];
    return all.map(r => ({ ...r, layout: layoutRow(r.items, d.days) }))
      .filter(r => (show === "all" || (show === "crew") === r.crew)
        && (!company || (!r.crew && String(r.companyId) === company))
        && (!q.trim() || `${r.name} ${r.sub ?? ""} ${r.items.map(i => i.label).join(" ")}`.toLowerCase().includes(q.trim().toLowerCase()))
        && (!onlyClash || r.layout.clash.length > 0));
  }, [d, show, company, q, onlyClash]);
  const companies = useMemo(() => [...new Map(d.staff.filter(s => s.company).map(s => [s.company!.id, s.company!.name])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [d.staff]);
  const clashPeople = rows.filter(r => r.layout.clash.length).length;
  const n = d.days.length;
  const cols = `${NAME_W}px repeat(${n}, minmax(${DAY_W}px, 1fr))`;
  const off = (day: string) => wd(day) === 0 || wd(day) === 6 || BANK_HOLIDAYS.has(day);
  const staffRows = rows.filter(r => !r.crew), crewRows = rows.filter(r => r.crew);

  const rowEl = (r: (typeof rows)[number]) => (
    <div key={r.key} role="row" className="grid border-t" style={{ gridTemplateColumns: cols, gridTemplateRows: `repeat(${r.layout.lanes}, minmax(${LANE_H}px, auto))`, borderColor: "var(--psg-card-border)", rowGap: 2, paddingBlock: 3 }}>
      <div role="rowheader" className="px-3 py-1.5 text-sm text-white self-stretch flex flex-col justify-center gap-0.5 min-w-0 sticky left-0 z-[2]" style={{ gridColumn: 1, gridRow: `1 / span ${r.layout.lanes}`, backgroundColor: "var(--psg-card-bg)", margin: "-3px 0" }} title={r.sub ? `${r.name} · ${r.sub}` : r.name}>
        <span className="block truncate leading-tight">{r.name}</span>{r.sub && <span className="block text-[11px] truncate leading-tight" style={muted}>{shortSub(r.sub)}</span>}
      </div>
      {d.days.map((day, i) => {
        const clash = r.layout.clash.includes(i);
        const says = clash ? `${r.name}: clash ${longDay(day)}: ${clashWords(r.items, day)}` : "";
        return (off(day) || clash || day === d.today) ? <div key={day} aria-hidden={!clash} title={clash ? `Clash ${longDay(day)}: ${clashWords(r.items, day)}` : undefined}
          {...(clash ? { role: "button", tabIndex: 0, onClick: () => setNote(says), onFocus: () => setNote(says), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setNote(says); } } } : {})}
          style={{ gridColumn: i + 2, gridRow: "1 / -1", margin: "-3px 0", background: clash ? "rgba(248,113,113,0.28)" : day === d.today ? "rgba(147,197,253,0.10)" : "rgba(255,255,255,0.035)", boxShadow: clash ? "inset 0 0 0 1px rgba(248,113,113,0.7)" : undefined }}>
          {clash && <span className="sr-only">{`Clash on ${longDay(day)}: ${clashWords(r.items, day)}`}</span>}
        </div> : null;
      })}
      {r.layout.bars.map((b, k) => {
        const c = hex(b.item.color, b.item.kind);
        const tip = `${KIND_WORD[b.item.kind]}: ${b.item.label}${b.item.sub ? ` · ${b.item.sub}` : ""}${b.item.pending ? " · waiting for approval" : ""} · ${longDay(d.days[b.start])}${b.end > b.start ? ` to ${longDay(d.days[b.end])}` : ""}`;
        const style: React.CSSProperties = { gridColumn: `${b.start + 2} / ${b.end + 3}`, gridRow: b.lane + 1, zIndex: 1, minWidth: 0, borderLeft: `3px solid ${c}`, borderRadius: 4, padding: "0 6px", fontSize: 11, lineHeight: `${LANE_H}px`, color: "#fff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textDecoration: "none",
          background: b.item.pending ? `repeating-linear-gradient(135deg, ${c}33 0 6px, transparent 6px 12px)` : `${c}40`, outline: b.item.pending ? `1px dashed ${c}` : undefined };
        const label = `${b.item.label}${b.item.pending ? " (waiting)" : ""}`;
        return b.item.href ? <a key={k} href={b.item.href} title={tip} aria-label={tip} style={style} onFocus={() => setNote(`${r.name}: ${tip}`)}>{label}</a>
          : <span key={k} title={tip} aria-label={tip} style={{ ...style, cursor: "pointer" }} role="button" tabIndex={0} onClick={() => setNote(`${r.name}: ${tip}`)} onFocus={() => setNote(`${r.name}: ${tip}`)}>{label}</span>;
      })}
    </div>
  );

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold text-white m-0">Resource planner</h1>
          <p className="text-sm m-0 mt-1" style={muted}>Who&apos;s on which show, hire or crew job, and who&apos;s off, day by day. Red days are clashes: two jobs at once, or work on a day off.</p>
        </div>
        <a href="/leave" className="text-sm font-semibold" style={{ color: "var(--psg-blue-light, #93c5fd)" }}>Holidays and leave →</a>
      </header>

      <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Weeks and filters">
        <button type="button" style={inp} disabled={busy} onClick={() => load(shift(d.days[0], -7 * d.weeks))} aria-label="Earlier weeks">←</button>
        <input type="date" aria-label="Week of" style={inp} value={d.days[0]} onChange={e => e.target.value && load(e.target.value)} />
        <button type="button" style={inp} disabled={busy} onClick={() => load(shift(d.days[0], 7 * d.weeks))} aria-label="Later weeks">→</button>
        <button type="button" style={inp} disabled={busy} onClick={() => load(d.today)}>This week</button>
        <select aria-label="How many weeks" style={inp} value={d.weeks} onChange={e => load(d.days[0], Number(e.target.value))}>
          {[1, 2, 4, 6, 8, 12].map(w => <option key={w} value={w}>{w} week{w === 1 ? "" : "s"}</option>)}</select>
        <select aria-label="Who" style={inp} value={show} onChange={e => setShow(e.target.value as typeof show)}>
          <option value="all">Staff and crew</option><option value="staff">PSG staff</option><option value="crew">Freelance crew</option></select>
        {companies.length > 1 && <select aria-label="Company" style={inp} value={company} onChange={e => setCompany(e.target.value)}>
          <option value="">Every company</option>{companies.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>}
        <input type="search" aria-label="Search people and jobs" placeholder="Search people or jobs" style={{ ...inp, minWidth: 180 }} value={q} onChange={e => setQ(e.target.value)} />
        <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={onlyClash} onChange={e => setOnlyClash(e.target.checked)} />Only clashes</label>
        <span className="text-sm" style={{ color: clashPeople ? "#fca5a5" : "var(--psg-muted)" }}>{clashPeople ? `${clashPeople} ${clashPeople === 1 ? "person has" : "people have"} clashes` : "No clashes"}{busy ? " · loading…" : ""}</span>
      </div>

      <div className="flex flex-wrap gap-4 text-xs" style={muted} aria-label="Key">
        {(["show", "hire", "crew", "leave"] as const).map(k => <span key={k} className="flex items-center gap-1"><span style={{ width: 14, height: 10, background: `${KIND_COLOR[k]}40`, borderLeft: `3px solid ${KIND_COLOR[k]}` }} />{k === "show" ? "Show (its colour)" : k === "leave" ? "Holiday or leave" : KIND_WORD[k]}</span>)}
        <span className="flex items-center gap-1"><span style={{ width: 14, height: 10, outline: "1px dashed #34d399", background: "repeating-linear-gradient(135deg, #34d39933 0 3px, transparent 3px 6px)" }} />Waiting for approval</span>
        <span className="flex items-center gap-1"><span style={{ width: 14, height: 10, background: "rgba(248,113,113,0.28)", boxShadow: "inset 0 0 0 1px rgba(248,113,113,0.7)" }} />Clash</span>
      </div>

      <p className="text-sm m-0 min-h-[1.25rem]" style={{ color: note?.includes(": clash ") ? "#fca5a5" : "var(--psg-muted)" }} aria-live="polite">{note ?? ""}</p>
      <div className="rounded-xl border overflow-x-auto" style={card}>
        <div role="table" aria-label="Resource planner" style={{ minWidth: NAME_W + n * DAY_W }}>
          <div role="row" className="grid sticky top-0 z-10" style={{ gridTemplateColumns: cols, backgroundColor: "var(--psg-card-bg)" }}>
            <div role="columnheader" className="px-3 py-1 text-[11px] uppercase tracking-wider sticky left-0 z-[2]" style={{ ...muted, gridRow: "1 / span 2", backgroundColor: "var(--psg-card-bg)" }}>{rows.length} {rows.length === 1 ? "person" : "people"}</div>
            {Array.from({ length: d.weeks }, (_, w) => <div key={w} className="px-1 py-1 text-[11px] font-semibold text-white border-l" style={{ gridColumn: `${w * 7 + 2} / span 7`, borderColor: "var(--psg-card-border)" }}>w/c {longDay(d.days[w * 7])}</div>)}
            {d.days.map((day, i) => <div key={day} role="columnheader" aria-label={longDay(day)} className="text-center text-[10px] py-0.5" style={{ gridColumn: i + 2, gridRow: 2, color: day === d.today ? "#93c5fd" : off(day) ? "var(--psg-muted)" : "#fff", fontWeight: day === d.today ? 700 : 400 }}>{"SMTWTFS"[wd(day)]}<br />{dayNum(day)}</div>)}
          </div>
          {show !== "crew" && staffRows.length > 0 && <>
            <div className="px-3 py-1 text-[11px] uppercase tracking-wider border-t" style={{ ...muted, borderColor: "var(--psg-card-border)" }}>PSG staff</div>
            {staffRows.map(rowEl)}
          </>}
          {show !== "staff" && crewRows.length > 0 && <>
            <div className="px-3 py-1 text-[11px] uppercase tracking-wider border-t" style={{ ...muted, borderColor: "var(--psg-card-border)" }}>Freelance crew booked these weeks</div>
            {crewRows.map(rowEl)}
          </>}
          {!rows.length && <p className="px-3 py-6 text-sm m-0" style={muted}>Nobody matches.</p>}
        </div>
      </div>
    </div>
  );
}
