"use client";

// Events stage 5.1: the Events dashboard.
import { ArrowLeft } from "lucide-react";
import { Button, Panel, StatTile } from "@/components/nl";

type Row = { name: string; events: number; revenue: number; margin: number | null; score: number | null };
export type DashData = {
  year: number; revenue: number; target: number | null; toTarget: number | null;
  margin: number | null; marginTarget: number | null; marginFrom: number; score: number | null; scoreFrom: number;
  rebooked: number | null; rebookFrom: number; byType: (Row & { key: string })[]; byClient: Row[]; byLead: Row[];
};
const gbp = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;
const pct = (n: number | null) => (n == null ? "–" : `${n}%`);
const muted = { color: "var(--nl-text-muted)" } as const;
const line = { borderTop: "1px solid var(--nl-border)" } as const;

function Table({ rows, cols }: { rows: Row[]; cols: ("events" | "revenue" | "margin" | "score")[] }) {
  const head = { events: "Events", revenue: "Revenue", margin: "Margin", score: "Score" };
  const cell = (r: Row, c: (typeof cols)[number]) => (c === "events" ? r.events : c === "revenue" ? gbp(r.revenue) : c === "margin" ? pct(r.margin) : r.score ?? "–");
  if (!rows.length) return <p className="text-sm m-0" style={muted}>No confirmed events this year.</p>;
  return (
    <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
      <thead><tr className="nl-caps text-left"><th className="py-1 font-normal" />{cols.map(c => <th key={c} className="py-1 font-normal text-right">{head[c]}</th>)}</tr></thead>
      <tbody>{rows.map(r => <tr key={r.name} style={line}><td className="py-2 pr-2">{r.name}</td>{cols.map(c => <td key={c} className="py-2 text-right" style={r.events ? undefined : muted}>{cell(r, c)}</td>)}</tr>)}</tbody>
    </table>
  );
}

export default function Dashboard({ d }: { d: DashData }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="m-0" style={{ fontSize: 28, fontWeight: 800 }}>Events dashboard</h1>
          <p className="m-0 text-sm" style={muted}>{`${d.year} · all event types · confirmed events onwards`}</p>
        </div>
        <div className="ml-auto flex gap-2">
          <Button kind="outline" icon={ArrowLeft} href="/events">All events</Button>
          <Button kind="outline" href={`/events/dashboard?year=${d.year - 1}`}>{String(d.year - 1)}</Button>
          <Button kind="outline" href={`/events/dashboard?year=${d.year + 1}`}>{String(d.year + 1)}</Button>
        </div>
      </div>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
        <StatTile label={`Revenue ${d.year}`} value={gbp(d.revenue)} line={d.target != null ? (d.toTarget ? `target ${gbp(d.target)} · ${gbp(d.toTarget)} to go` : `target ${gbp(d.target)} reached`) : "no target set (Events › Set up)"} tone={d.target != null && !d.toTarget ? "good" : undefined} />
        <StatTile label="Average margin" value={pct(d.margin)} line={d.marginFrom ? `${d.marginFrom} closed event${d.marginFrom === 1 ? "" : "s"}${d.marginTarget != null ? ` · target ${d.marginTarget}%` : ""}` : "once events close"} tone={d.margin != null && d.marginTarget != null ? (d.margin >= d.marginTarget ? "good" : "warn") : undefined} />
        <StatTile label="Client score" value={d.score == null ? "–" : `${d.score} / 10`} line={d.scoreFrom ? `across ${d.scoreFrom} event${d.scoreFrom === 1 ? "" : "s"}` : "from the debriefs"} />
        <StatTile label="Re-booked" value={pct(d.rebooked)} line={d.rebookFrom ? `of ${d.rebookFrom} finished, for next year` : "once events finish"} />
      </div>
      <Panel title="By event type"><Table rows={d.byType} cols={["events", "revenue", "margin", "score"]} /></Panel>
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
        <Panel title="By client"><Table rows={d.byClient} cols={["revenue", "events"]} /></Panel>
        <Panel title="By events lead"><Table rows={d.byLead} cols={["revenue", "margin"]} /></Panel>
      </div>
    </div>
  );
}
