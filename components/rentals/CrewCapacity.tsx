"use client";
// Capacity on a quote's crew (8 Dec 2026): for each role on each day, how many in the crew directory do
// it, how many are free, and what other bookings still want, so we can see early if a job may be hard
// to staff. Opened on demand; it then follows the crew lines as they change.
import { Fragment, useEffect, useState } from "react";
import { muted } from "@/lib/twsUi";
import { dayHeading } from "@/lib/hirePdf";

type Row = { role: string; date: string; needed: number; inDirectory: number; free: number; wantedElsewhere: number; short: number; freeNames: string[] };
export type CapacityIn = { role: string; date: string; days: number; people: number };

export default function CrewCapacity({ S, hireId, lines }: { S: string; hireId?: number; lines: CapacityIn[] }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [shown, setShown] = useState<string | null>(null); // the row whose free names are listed
  const key = JSON.stringify(lines);
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(async () => {
      const r = await fetch(`${S}/crew-capacity`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lines, hireId }) }).catch(() => null);
      setRows(r?.ok ? (await r.json()).rows : null);
    }, 500);
    return () => clearTimeout(t);
  }, [open, key, S, hireId]); // eslint-disable-line react-hooks/exhaustive-deps -- key stands for lines
  const shortDays = rows?.filter(r => r.short > 0).length ?? 0;
  return (
    <div className="flex flex-col gap-2" aria-label="Crew capacity">
      <button type="button" className="self-start text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Hide capacity" : "Check capacity: can we staff it?"}</button>
      {open && (rows == null ? <p className="text-sm" style={muted}>Looking at the crew directory…</p> : !rows.length ? <p className="text-sm" style={muted}>Give each crew line a role and a day to see who&apos;s free.</p> : (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs" style={muted}>Free means in the crew directory for the role (by discipline or skills), not booked elsewhere, not on leave and not marked as can&apos;t work that day. Wanted elsewhere is places other bookings still have to fill for the role that day.
            {shortDays ? ` ${shortDays} role-day${shortDays === 1 ? " looks" : "s look"} short.` : " Looks staffable."}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr>{["Day", "Role", "Needed", "Free", "Wanted elsewhere", ""].map((h, i) => <th key={h + i} className="py-1 px-2 text-xs font-semibold" style={{ ...muted, textAlign: i > 1 && i < 5 ? "right" : "left", borderBottom: "2px solid var(--tws-line)" }}>{h}</th>)}</tr></thead>
              <tbody>{rows.map(r => {
                const k = `${r.role}|${r.date}`;
                const tone = !r.inDirectory || r.short ? { background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" } : { background: "var(--tws-ok-bg, var(--tws-tint))", color: "var(--tws-ok-ink, inherit)" };
                return (<Fragment key={k}>
                  <tr style={{ borderBottom: "1px solid var(--tws-line)" }}>
                    <td className="py-1 px-2 whitespace-nowrap">{dayHeading(r.date)}</td>
                    <td className="py-1 px-2">{r.role}</td>
                    <td className="py-1 px-2 text-right">{r.needed}</td>
                    <td className="py-1 px-2 text-right">{r.free === 0 ? 0 : <button type="button" className="underline" onClick={() => setShown(shown === k ? null : k)}>{r.free}</button>}<span style={muted}> of {r.inDirectory}</span></td>
                    <td className="py-1 px-2 text-right">{r.wantedElsewhere || "—"}</td>
                    <td className="py-1 px-2"><span className="text-[11px] font-bold px-2 py-0.5 whitespace-nowrap" style={tone}>{!r.inDirectory ? "No one does this role" : r.short ? `Short by ${r.short}` : "OK"}</span></td>
                  </tr>
                  {shown === k && <tr><td colSpan={6} className="py-1 px-2 text-xs" style={muted}>Free: {r.freeNames.join(", ")}{r.free > r.freeNames.length ? ` and ${r.free - r.freeNames.length} more` : ""}</td></tr>}
                </Fragment>);
              })}</tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}
