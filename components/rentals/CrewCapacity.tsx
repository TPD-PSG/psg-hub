"use client";
// Capacity on a quote's crew (8 Dec 2026): for each role on each day, how many in the crew directory do
// it and are free, and what other bookings still want. Shown on each crew line as a box: green when
// it's covered, red with "-1" when we're a person short (the worst of its days). Hover for the detail.
import { useEffect, useState } from "react";

type Row = { role: string; date: string; needed: number; inDirectory: number; free: number; wantedElsewhere: number; short: number; freeNames: string[] };
export type CapacityIn = { role: string; date: string; days: number; people: number };
export type LineCap = { short: number; title: string };

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The capacity for the quote's crew lines, looked up again (after a pause) as they change. */
export function useCrewCapacity(S: string, hireId: number | undefined, lines: CapacityIn[]) {
  const [rows, setRows] = useState<Row[]>([]);
  const key = JSON.stringify(lines);
  useEffect(() => {
    if (!lines.length) return;
    const t = setTimeout(async () => {
      const r = await fetch(`${S}/crew-capacity`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lines, hireId }) }).catch(() => null);
      if (r?.ok) setRows((await r.json()).rows);
    }, 600);
    return () => clearTimeout(t);
  }, [key, S, hireId]); // eslint-disable-line react-hooks/exhaustive-deps -- key stands for lines
  // One line's box: the worst of its days for its role
  return (l: CapacityIn | null): LineCap | null => {
    if (!l || !l.role) return null;
    const mine = Array.from({ length: Math.max(1, l.days) }, (_, i) => rows.find(r => r.role.toLowerCase() === l.role.toLowerCase() && r.date === addDays(l.date, i))).filter((r): r is Row => !!r);
    if (!mine.length) return null;
    const worst = mine.reduce((a, b) => (b.short > a.short || (b.short === a.short && b.free < a.free) ? b : a));
    const who = worst.freeNames.length ? `: ${worst.freeNames.slice(0, 12).join(", ")}${worst.free > 12 ? ` and ${worst.free - 12} more` : ""}` : "";
    const title = !worst.inDirectory ? `No one in the crew directory does ${worst.role}`
      : `${worst.free} of ${worst.inDirectory} free for ${worst.role} on ${worst.date}${worst.wantedElsewhere ? `, ${worst.wantedElsewhere} wanted by other bookings` : ""}; ${worst.needed} needed${who}`;
    return { short: !worst.inDirectory ? worst.needed : worst.short, title };
  };
}

/** The box: green when covered, red with how many we're short. */
export function CapBox({ cap }: { cap: LineCap | null | undefined }) {
  if (!cap) return null;
  const ok = cap.short === 0;
  return (
    <span title={cap.title} aria-label={ok ? `Covered. ${cap.title}` : `Short by ${cap.short}. ${cap.title}`} className="text-xs font-bold px-2 py-0.5 shrink-0 cursor-help"
      style={{ background: ok ? "#1f8a4c" : "#c0392b", color: "#fff", minWidth: 28, textAlign: "center", borderRadius: 4 }}>
      {ok ? "✓" : `-${cap.short}`}
    </span>
  );
}
