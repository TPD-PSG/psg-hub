"use client";

// Replacing TeamTrack, stage 2c (7 Dec 2026): the crew grid. People down the side, typed freelancer,
// crew or staff; days across (2 to 8 weeks, it scrolls sideways); each day coloured by their crew
// booking status, with other work, leave and can't-work days. Clash days are ringed in red and listed
// in the banner. Filters: worker type, booking status, search, people with work, clashes only.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PICK_STATUS } from "@/lib/crewPickCore";
import { byDay, cellClass, clashOn, clashes, filterPeople, isBankHoliday, sortPeople, STATUS_CELL, KIND_CELL, type GridEntry, type GridPerson } from "@/lib/crewGridCore";
import { useCrewHref } from "@/components/CrewBase";
import { londonToday } from "@/lib/today";

type Data = { days: string[]; people: GridPerson[]; canEdit: boolean };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" } as const;
const muted = { color: "var(--psg-muted)" } as const;
const field = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" } as const;
const TYPES = { freelancer: "Freelancer", crew: "Crew", staff: "Staff" } as const;
const TYPE_CHIP: Record<string, string> = { freelancer: "bg-sky-900/50 text-sky-200", crew: "bg-amber-900/50 text-amber-200", staff: "bg-white/10 text-gray-200" };
const SHORT: Record<string, string> = { quote: "Quote", pencil: "Pencil", confirmed: "Conf", sheet_sent: "Sheet", times_confirmed: "Times" };
const STATUSES = ["quote", "pencil", "confirmed", "sheet_sent", "times_confirmed"] as const;
const today = () => londonToday();
const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const wd = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "narrow", timeZone: "UTC" });
const dm = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", timeZone: "UTC" });
const long = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const isWeekend = (iso: string) => [0, 6].includes(new Date(`${iso}T12:00:00Z`).getUTCDay());
/** Shading for a day: bank holidays greyer than weekends (stage 5e). */
const dayShade = (iso: string) => (isBankHoliday(iso) ? "rgba(148,163,184,0.16)" : isWeekend(iso) ? "rgba(255,255,255,0.03)" : undefined);
const words = (e: GridEntry) => `${e.label}${e.sub ? ` (${e.sub})` : ""}${e.kind === "booking" ? `: ${PICK_STATUS[e.status as keyof typeof PICK_STATUS] ?? e.status}` : e.pending ? " (waiting)" : ""}`;

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button aria-pressed={on} onClick={onClick} className={`text-xs px-2 py-1 rounded border ${on ? "text-white" : ""}`} style={on ? { borderColor: "#93c5fd", backgroundColor: "rgba(59,130,246,0.2)" } : { ...muted, borderColor: "var(--psg-card-border)" }}>{children}</button>;
}

export default function CrewGridView() {
  const h = useCrewHref(); // crewing links stay inside the Rentals & Crew space
  const [from, setFrom] = useState(today());
  const [weeks, setWeeks] = useState(2);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [types, setTypes] = useState<string[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [busyOnly, setBusyOnly] = useState(true);
  const [clashOnly, setClashOnly] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(`/api/crew/grid?from=${from}&weeks=${weeks}`).then(async r => {
      const d = await r.json().catch(() => ({}));
      if (!live) return;
      if (r.ok) { setData(d); setError(""); } else setError(r.status === 403 ? "You don't have the Crew area." : d.error ?? "Couldn't load the grid");
    }).catch(() => live && setError("Couldn't reach the Hub"));
    return () => { live = false; };
  }, [from, weeks]);

  const days = useMemo(() => data?.days ?? [], [data]);
  const rows = useMemo(() => (data ? sortPeople(filterPeople(data.people, days, { types, statuses, q, busyOnly, clashOnly }), days) : []), [data, days, types, statuses, q, busyOnly, clashOnly]);
  const allClashes = useMemo(() => (data ? clashes(data.people, days) : []), [data, days]);
  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter(x => x !== v) : [...list, v]);
  const t = today();

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs m-0"><Link href={h("/crew/bookings")} className="text-blue-400 hover:text-blue-300">Bookings</Link></p>
          <h1 className="text-2xl font-bold text-white m-0">Crew grid</h1>
          <p className="text-sm m-0" style={muted}>Who&apos;s on what, day by day, by booking status.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => setFrom(shift(days[0] ?? from, -7))} className="px-3 py-1.5 rounded border text-sm text-white" style={{ borderColor: "var(--psg-card-border)" }} aria-label="A week earlier">‹ Week</button>
          <button onClick={() => setFrom(today())} className="px-3 py-1.5 rounded border text-sm text-white" style={{ borderColor: "var(--psg-card-border)" }}>This week</button>
          <button onClick={() => setFrom(shift(days[0] ?? from, 7))} className="px-3 py-1.5 rounded border text-sm text-white" style={{ borderColor: "var(--psg-card-border)" }} aria-label="A week later">Week ›</button>
          <label className="text-xs flex items-center gap-1" style={muted}>Show
            <select value={weeks} onChange={e => setWeeks(Number(e.target.value))} className="rounded px-2 py-1.5 text-sm text-white border" style={field}>
              {[1, 2, 4, 6, 8].map(n => <option key={n} value={n}>{n} {n === 1 ? "week" : "weeks"}</option>)}
            </select>
          </label>
        </div>
      </div>

      <div className="rounded-lg border p-3 flex flex-wrap items-center gap-2" style={card} role="group" aria-label="Filters">
        {Object.entries(TYPES).map(([k, l]) => <Chip key={k} on={types.includes(k)} onClick={() => toggle(types, setTypes, k)}>{l}</Chip>)}
        <span className="w-px h-5" style={{ backgroundColor: "var(--psg-card-border)" }} />
        {STATUSES.map(s => <Chip key={s} on={statuses.includes(s)} onClick={() => toggle(statuses, setStatuses, s)}>{PICK_STATUS[s]}</Chip>)}
        <span className="w-px h-5" style={{ backgroundColor: "var(--psg-card-border)" }} />
        <Chip on={busyOnly} onClick={() => setBusyOnly(!busyOnly)}>Only people with work</Chip>
        <Chip on={clashOnly} onClick={() => setClashOnly(!clashOnly)}>Only clashes</Chip>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search names or departments" aria-label="Search" className="min-w-0 flex-1 rounded px-2 py-1 text-sm text-white border" style={field} />
      </div>

      {allClashes.length > 0 && (
        <div role="status" className="rounded border p-3 text-sm space-y-1" style={{ borderColor: "rgba(239,68,68,0.6)", backgroundColor: "rgba(239,68,68,0.08)" }}>
          <p className="m-0 font-semibold text-red-300">{allClashes.length} {allClashes.length === 1 ? "clash" : "clashes"} in these weeks</p>
          {allClashes.slice(0, 5).map(c => <p key={`${c.key}${c.date}`} className="m-0 text-red-100">{c.person}, {long(c.date)}: {c.what.join(" and ")}</p>)}
          {allClashes.length > 5 && <p className="m-0" style={muted}>and {allClashes.length - 5} more.</p>}
          {!clashOnly && <button onClick={() => { setClashOnly(true); setBusyOnly(false); }} className="text-xs underline text-red-200">Show only people with clashes</button>}
        </div>
      )}

      <div className="flex flex-wrap gap-3 text-xs items-center" style={muted} aria-label="Key">
        {STATUSES.map(s => <span key={s} className="flex items-center gap-1"><span className={`inline-block w-3 h-3 rounded-sm ${STATUS_CELL[s]}`} />{PICK_STATUS[s]}</span>)}
        <span className="flex items-center gap-1"><span className={`inline-block w-3 h-3 rounded-sm ${KIND_CELL.work}`} />Other work</span>
        <span className="flex items-center gap-1"><span className={`inline-block w-3 h-3 rounded-sm ${KIND_CELL.leave}`} />Leave</span>
        <span className="flex items-center gap-1"><span className={`inline-block w-3 h-3 rounded-sm ${KIND_CELL.off}`} />Not available</span>
        <span className="flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-sm" style={{ backgroundColor: "rgba(148,163,184,0.35)" }} />BH: bank holiday</span>
        <span className="flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-sm ring-2 ring-red-500" />Clash</span>
      </div>

      {error && <p role="alert" className="text-sm text-red-300 m-0">{error}</p>}
      {!data && !error && <p className="text-sm" style={muted}>Loading…</p>}
      {data && (
        <div className="rounded-lg border overflow-x-auto" style={card}>
          <table className="text-xs border-collapse" style={{ minWidth: "100%" }}>
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 z-10 text-left px-3 py-2 font-semibold text-white min-w-[12rem]" style={{ backgroundColor: "var(--psg-card-bg)" }}>{rows.length} {rows.length === 1 ? "person" : "people"}</th>
                {days.map(d => (
                  <th key={d} scope="col" className={`px-0.5 py-1 font-normal text-center min-w-[2.25rem] ${d === t ? "text-white" : ""}`} style={{ ...(d === t ? {} : muted), backgroundColor: dayShade(d) }} title={isBankHoliday(d) ? `${long(d)}: bank holiday` : long(d)}>
                    <div>{wd(d)}</div><div className={d === t ? "font-bold" : ""}>{dm(d)}</div>
                    {isBankHoliday(d) && <div className="text-[9px] leading-none mt-0.5" aria-label="Bank holiday">BH</div>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(p => {
                const bd = byDay(p, days);
                return (
                  <tr key={p.key} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                    <th scope="row" className="sticky left-0 z-10 text-left px-3 py-1.5 font-normal" style={{ backgroundColor: "var(--psg-card-bg)" }}>
                      {p.kind === "crew" ? <Link href={h(`/crew/${p.id}`)} className="text-white hover:underline">{p.name}</Link> : <span className="text-white">{p.name}</span>}
                      <div className="flex items-center gap-1 mt-0.5"><span className={`px-1 rounded text-[10px] ${TYPE_CHIP[p.type]}`}>{TYPES[p.type as keyof typeof TYPES]}</span>{p.discipline && <span className="truncate max-w-[8rem]" style={muted}>{p.discipline}</span>}</div>
                    </th>
                    {days.map(d => {
                      const es = bd[d];
                      const clash = clashOn(es);
                      const first = es.find(e => e.kind === "booking") ?? es[0];
                      const tip = es.length ? `${long(d)}: ${es.map(words).join("; ")}${clash ? ". Clash" : ""}` : undefined;
                      const inner = first ? (
                        <span className={`flex flex-col justify-center items-center h-8 rounded-sm text-[10px] leading-none overflow-hidden ${cellClass(first)} ${clash ? "ring-2 ring-red-500" : ""}`}>
                          {first.kind === "booking" ? SHORT[first.status ?? ""] ?? "Quote" : first.kind === "off" ? "N/A" : first.kind === "leave" ? "Leave" : "Busy"}
                          {es.length > 1 && <span className="mt-0.5">+{es.length - 1}</span>}
                        </span>
                      ) : null;
                      return (
                        <td key={d} className="px-0.5 py-1 align-middle" style={{ backgroundColor: dayShade(d) }} title={tip ?? (isBankHoliday(d) ? `${long(d)}: bank holiday` : undefined)}>
                          {first?.href ? <Link href={h(first.href)} aria-label={tip}>{inner}</Link> : inner ? <span aria-label={tip} role="img">{inner}</span> : null}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={days.length + 1} className="px-3 py-4" style={muted}>{busyOnly ? "No one has work in these weeks. Untick “Only people with work” to see everyone." : "No one matches."}</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs m-0" style={muted}>Hover or tap a day for what&apos;s on. Work for a company you can&apos;t see shows as Busy. Quotes (not told yet) don&apos;t count as clashes.</p>
    </div>
  );
}
