"use client";

// Group H&S stage 5 (board 6, 10 Dec 2026): every check across the group, worst first: site checks set
// up here, TWS machine checks and Rentals kit inspections (logged where they are). A calendar of what's
// due, failed checks' open actions, and setting up a new check.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { STATUS_LABEL, occurrences, isUnit, type CheckStatus } from "@/lib/hsChecksCore";
import type { ChecksPage } from "@/lib/hsChecks";
import CheckForm from "./CheckForm";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const primary = { background: "#C9D2F0", color: "#000C3B" };
const outline = { border: "1px solid #C9D2F0", color: "#C9D2F0" };
export const STATUS_TONE: Record<CheckStatus, { background: string; color: string }> = {
  failed: { background: "#3A1820", color: "#FFB4A8" }, overdue: { background: "#3A1820", color: "#FFB4A8" },
  due: { background: "#2A2410", color: "#F2C46B" }, first: { background: "#2A2410", color: "#F2C46B" }, ok: { background: "#123B2C", color: "#7FE0A8" },
};
const SOURCE = { site: "Site check", tws: "TWS equipment", rentals: "Rentals kit", assets: "Company asset" };
const short = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "2-digit", timeZone: "Europe/London" }) : "—");
const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);

export default function ChecksView({ data, code }: { data: ChecksPage; code: string | null }) {
  const router = useRouter();
  const [view, setView] = useState<"list" | "calendar">("list");
  const [source, setSource] = useState<"all" | "site" | "tws" | "rentals" | "assets">("all");
  const [adding, setAdding] = useState(false);
  const [picking, setPicking] = useState(false);
  const lines = data.lines.filter(l => (!code || l.company === code) && (source === "all" || l.source === source));
  const actions = data.actions.filter(a => !code || a.company === code);
  const canAdd = data.me.editCompanyIds.length > 0;
  const siteChecks = data.lines.filter(l => l.source === "site" && (!code || l.company === code));
  const counts = (s: CheckStatus[]) => lines.filter(l => s.includes(l.status)).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm m-0 mr-auto" style={muted}>Every inspection due across the group: <strong className="text-red-300">{counts(["overdue", "failed"])}</strong> overdue or failed, <strong className="text-amber-300">{counts(["due"])}</strong> due soon.</p>
        {siteChecks.length > 0 && <button type="button" onClick={() => setPicking(true)} className="text-sm font-bold px-3 py-1.5" style={outline}>Log a check</button>}
        {siteChecks.length > 0 && <Link href="/health-safety/check-labels" className="text-sm font-bold px-3 py-1.5" style={outline}>QR labels</Link>}
        {canAdd && <button type="button" onClick={() => setAdding(true)} className="text-sm font-bold px-3 py-1.5" style={primary}>Set up a check</button>}
      </div>

      {actions.length > 0 && (
        <section className="rounded-xl border px-4 py-3" style={{ ...card, borderColor: "#FFB4A8" }} aria-label="Actions from failed checks">
          <h2 className="text-base font-extrabold text-white m-0 mb-2">Actions from failed checks</h2>
          <ul className="list-none p-0 m-0 text-sm">
            {actions.map(a => (
              <li key={a.recordId} className="flex flex-wrap gap-x-3 gap-y-1 py-1.5" style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                <Link href={`/health-safety/checks/${a.checkId}`} className="font-bold text-blue-300 hover:underline">{a.check}</Link>
                <span className="text-white">{a.text}</span>
                <span className="ml-auto text-xs" style={{ color: a.overdue ? "#FFB4A8" : "var(--psg-muted)" }}>{a.owner ?? "No one"} · by {short(a.due)}{a.overdue ? " (overdue)" : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-xl border px-4 py-3" style={card} aria-label="Inspections and checks">
        <div className="flex flex-wrap items-center gap-1 mb-3">
          {(["list", "calendar"] as const).map(v => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className="text-sm px-3 py-1 font-semibold" style={view === v ? primary : muted}>{v === "list" ? "Due list" : "Calendar"}</button>
          ))}
          <select value={source} onChange={e => setSource(e.target.value as typeof source)} aria-label="Which checks" className="ml-auto text-xs rounded px-2 py-1 border" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.04)", color: "#fff" }}>
            <option value="all">All checks</option><option value="site">Site checks</option><option value="tws">TWS equipment</option><option value="rentals">Rentals kit</option><option value="assets">Company assets</option>
          </select>
        </div>
        {view === "list" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead><tr className="text-left text-[11px]" style={muted}>{["Check", "Where", "How often", "Last", "Next", ""].map(h => <th key={h} className="font-bold py-1.5 pr-3">{h}</th>)}</tr></thead>
              <tbody>
                {lines.map(l => (
                  <tr key={l.key} style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                    <td className="py-2 pr-3">
                      <Link href={l.href} className="font-bold text-white hover:underline">{l.name}</Link>
                      <span className="block text-[11px]" style={muted}>{SOURCE[l.source]}{l.count ? ` · ${l.count} units` : ""}</span>
                    </td>
                    <td className="py-2 pr-3" style={muted}>{[l.place, data.companies.find(c => c.code === l.company)?.name].filter(Boolean).join(" · ")}</td>
                    <td className="py-2 pr-3" style={muted}>{l.often}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{short(l.last)}{l.lastPassed === false && <span className="text-red-300"> ✗</span>}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{l.status === "failed" ? "—" : short(l.due)}</td>
                    <td className="py-2 whitespace-nowrap">
                      <span className="text-xs font-bold px-2 py-0.5 mr-2" style={STATUS_TONE[l.status]}>{STATUS_LABEL[l.status]}</span>
                      {l.source === "site" && <Link href={`${l.href}?log=1`} className="text-xs font-bold text-blue-300 hover:underline">Log</Link>}
                    </td>
                  </tr>
                ))}
                {!lines.length && <tr><td colSpan={6} className="py-4" style={muted}>No checks here yet.</td></tr>}
              </tbody>
            </table>
          </div>
        ) : <Calendar lines={lines} />}
      </section>

      {adding && (
        <Modal title="Set up a check" onClose={() => setAdding(false)}>
          <CheckForm companies={data.companies.filter(c => data.me.editCompanyIds.includes(c.id))} staff={data.staff} onDone={id => { setAdding(false); router.push(`/health-safety/checks/${id}`); }} onCancel={() => setAdding(false)} />
        </Modal>
      )}
      {picking && (
        <Modal title="Log a check" onClose={() => setPicking(false)}>
          <ul className="list-none p-0 m-0 text-sm">
            {siteChecks.map(l => (
              <li key={l.key} style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                <Link href={`${l.href}?log=1`} className="flex items-center gap-2 py-2.5 text-white hover:underline">
                  <strong>{l.name}</strong><span className="text-xs" style={muted}>{l.place}</span>
                  <span className="ml-auto text-xs font-bold px-2 py-0.5" style={STATUS_TONE[l.status]}>{STATUS_LABEL[l.status]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </div>
  );
}

function Calendar({ lines }: { lines: ChecksPage["lines"] }) {
  const [offset, setOffset] = useState(0);
  const first = useMemo(() => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1, 12)); }, [offset]);
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0, 12));
  const daily = lines.filter(l => l.source === "site" && l.unit === "day" && l.every === 1);
  const byDay = new Map<string, { name: string; status: CheckStatus; href: string }[]>();
  for (const l of lines) {
    if (!l.due || daily.includes(l)) continue;
    const dates = l.source === "site" && l.every && isUnit(l.unit) ? occurrences(new Date(l.due), l.every, l.unit, first, new Date(last.getTime() + 86_399_000)) : [new Date(l.due)];
    for (const d of dates) {
      const k = ymd(d);
      if (k < ymd(first) || k > ymd(last)) continue;
      const list = byDay.get(k) ?? [];
      list.push({ name: l.name, status: d.getTime() === new Date(l.due).getTime() ? l.status : "ok", href: l.href });
      byDay.set(k, list);
    }
  }
  const lead = (first.getUTCDay() + 6) % 7;
  const cells = [...Array(lead).fill(null), ...Array.from({ length: last.getUTCDate() }, (_, i) => new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), i + 1, 12)))];
  const today = ymd(new Date());
  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        <button type="button" onClick={() => setOffset(o => o - 1)} className="text-sm px-2" style={muted} aria-label="Previous month">‹</button>
        <strong className="text-white text-sm">{first.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</strong>
        <button type="button" onClick={() => setOffset(o => o + 1)} className="text-sm px-2" style={muted} aria-label="Next month">›</button>
        {daily.length > 0 && <span className="ml-auto text-xs" style={muted}>Every day: {daily.map(l => l.name).join(", ")}</span>}
      </div>
      <div className="grid grid-cols-7 gap-1 text-[11px]">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(d => <div key={d} className="font-bold px-1" style={muted}>{d}</div>)}
        {cells.map((d, i) => {
          if (!d) return <div key={`b${i}`} />;
          const k = ymd(d), items = byDay.get(k) ?? [];
          return (
            <div key={k} className="min-h-[72px] rounded border p-1" style={{ borderColor: k === today ? "#C9D2F0" : "var(--psg-card-border)" }}>
              <div className="font-bold" style={muted}>{d.getUTCDate()}</div>
              {items.slice(0, 4).map((x, j) => <Link key={j} href={x.href} className="block truncate px-1 mt-0.5 no-underline" style={STATUS_TONE[x.status]} title={x.name}>{x.name}</Link>)}
              {items.length > 4 && <div style={muted}>+{items.length - 4} more</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
