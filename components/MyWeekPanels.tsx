"use client";

// Home tidy-ups (14 Dec 2026, roadmap quick win): My week (my shows' dates and my tasks for the next seven
// days) and My shows (pinned with the star on a production, then the ones I opened last). One version for
// each look: the classic Home and the new look.
import Link from "next/link";
import type { HomeShows, ShowCard } from "@/lib/myShows";
import type { WeekDay } from "@/lib/myShowsCore";
import { EmptyState, ListRow, Panel, Chip } from "@/components/nl";

const muted = { color: "var(--psg-muted)" };

// ── New look ─────────────────────────────────────────────────────────────────────────────────────
export function NewLookMyWeek({ shows }: { shows: HomeShows }) {
  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <div className="lg:col-span-3 min-w-0">
        <Panel title="My week" more={{ href: "/calendar", label: "Calendar" }} pad={shows.week.length === 0}>
          {shows.week.length === 0 ? <EmptyState title="Nothing in the next seven days" line="Your shows' key dates and tour stops, and your tasks, show here day by day." /> : shows.week.map(d => (
            <div key={d.day}>
              <div className="px-4 pt-3 pb-1 text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--nl-text-muted)" }}>{d.label}</div>
              {d.lines.map((l, i) => <ListRow key={i} href={l.href} title={l.title} line={l.line ?? undefined} chip={l.late ? <Chip tone="bad">Overdue</Chip> : l.kind === "task" ? <Chip>Task</Chip> : undefined} />)}
            </div>
          ))}
        </Panel>
      </div>
      <div className="lg:col-span-2 min-w-0">
        <Panel title="My shows" more={{ href: "/productions", label: "All productions" }} pad={!shows.starred.length && !shows.recent.length}>
          {!shows.starred.length && !shows.recent.length ? <EmptyState title="No shows pinned yet" line="Press the star next to a production's name to pin it here. Shows you've opened lately appear here too." /> : (
            <>
              {shows.starred.map(s => <ListRow key={s.id} href={`/productions/${s.id}`} dot={s.color} title={<>★ {s.name}</>} line={s.venue ?? undefined} />)}
              {shows.recent.length > 0 && <div className="px-4 pt-3 pb-1 text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--nl-text-muted)" }}>Opened lately</div>}
              {shows.recent.map(s => <ListRow key={s.id} href={`/productions/${s.id}`} dot={s.color} title={s.name} line={s.venue ?? undefined} />)}
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}

// ── Classic Home ─────────────────────────────────────────────────────────────────────────────────
const card = "rounded-xl border p-5";
const cardStyle = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const head = "text-xs font-bold tracking-widest uppercase mb-3";

function ShowLink({ s, star }: { s: ShowCard; star?: boolean }) {
  return (
    <Link href={`/productions/${s.id}`} className="flex items-center gap-2 py-2 border-b last:border-0 hover:bg-white/5 -mx-5 px-5 transition-colors min-w-0" style={{ borderColor: "var(--psg-card-border)" }}>
      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color ?? "rgba(255,255,255,0.25)" }} />
      <span className="text-sm text-white truncate">{star ? "★ " : ""}{s.name}</span>
      {s.venue && <span className="text-xs truncate ml-auto" style={muted}>{s.venue}</span>}
    </Link>
  );
}

function Days({ week }: { week: WeekDay[] }) {
  return (
    <div className="flex flex-col gap-3">
      {week.map(d => (
        <div key={d.day}>
          <div className="text-[11px] font-bold uppercase tracking-wider mb-1" style={muted}>{d.label}</div>
          {d.lines.map((l, i) => (
            <Link key={i} href={l.href} className="flex items-baseline gap-2 py-1.5 hover:bg-white/5 -mx-2 px-2 rounded transition-colors min-w-0">
              <span className="text-xs shrink-0 px-1.5 rounded" style={l.late ? { backgroundColor: "rgba(248,113,113,0.15)", color: "#fca5a5" } : { backgroundColor: "rgba(255,255,255,0.06)", color: "var(--psg-muted)" }}>{l.late ? "Late" : l.kind === "task" ? "Task" : "Date"}</span>
              <span className="text-sm text-white truncate">{l.title}</span>
              {l.line && <span className="text-xs truncate" style={muted}>{l.line}</span>}
            </Link>
          ))}
        </div>
      ))}
    </div>
  );
}

export function ClassicMyWeek({ shows }: { shows: HomeShows }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 mb-4">
      <div className={`${card} lg:col-span-3 min-w-0`} style={cardStyle}>
        <h2 className={head} style={muted}>My week</h2>
        {shows.week.length === 0 ? <p className="text-sm" style={muted}>Nothing in the next seven days. Your shows&apos; key dates and tour stops, and your tasks, show here day by day.</p> : <Days week={shows.week} />}
      </div>
      <div className={`${card} lg:col-span-2 min-w-0`} style={cardStyle}>
        <h2 className={head} style={muted}>My shows</h2>
        {!shows.starred.length && !shows.recent.length ? <p className="text-sm" style={muted}>Press the star next to a production&apos;s name to pin it here. Shows you&apos;ve opened lately appear here too.</p> : (
          <>
            {shows.starred.map(s => <ShowLink key={s.id} s={s} star />)}
            {shows.recent.length > 0 && <div className="text-[11px] font-bold uppercase tracking-wider mt-3 mb-1" style={muted}>Opened lately</div>}
            {shows.recent.map(s => <ShowLink key={s.id} s={s} />)}
          </>
        )}
      </div>
    </div>
  );
}
