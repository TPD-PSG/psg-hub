"use client";

// What's new (Dec 2026): newest first, a week at a time. Notes since you last looked are marked
// New; opening the page clears the dot on Help. TWS-only people see TWS notes in the TWS look.
import { useEffect, useState } from "react";
import Link from "next/link";
import { AREAS, mondayOfUk, weekLabel } from "@/lib/whatsNewCore";

type Note = { id: number; title: string; summary: string; area: string; href: string; screenshotUrl: string | null; shippedAt: string; highlight: boolean };
export type WhatsNewData = { notes: Note[]; twsOnly: boolean; roadmap: string; seenAt: string | null };

export default function WhatsNewView({ initial }: { initial: WhatsNewData | null }) {
  const [data, setData] = useState(initial);
  const [seenAt] = useState(initial?.seenAt ?? null);
  useEffect(() => {
    if (!initial) fetch("/api/whats-new").then(r => (r.ok ? r.json() : null)).then(d => d && setData(d)).catch(() => {});
    fetch("/api/whats-new", { method: "POST" }).then(() => window.dispatchEvent(new Event("whats-new-seen"))).catch(() => {});
  }, [initial]);

  if (!data) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Loading…</p>;
  const tws = data.twsOnly;
  const weeks = new Map<string, Note[]>();
  for (const n of data.notes) { const w = mondayOfUk(n.shippedAt); weeks.set(w, [...(weeks.get(w) ?? []), n]); }
  const isNew = (n: Note) => !seenAt || new Date(n.shippedAt) > new Date(seenAt);

  const c = tws
    ? { wrap: { backgroundColor: "#F5F2EC", color: "#1F2226", borderRadius: 12, padding: 20 }, card: { backgroundColor: "#FFFFFF", borderColor: "#E2DCD0" }, ink: "#1F2226", body: "#4A4E54", muted: "#6B6F75", label: "#8A5C30", link: "#8A5C30", badge: { backgroundColor: "#C49A6C", color: "#1F2226" } }
    : { wrap: {}, card: { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }, ink: "#FFFFFF", body: "var(--psg-text)", muted: "var(--psg-muted)", label: "var(--psg-muted)", link: "#C9D2F0", badge: { backgroundColor: "#F2C46B", color: "#000C3B" } };

  return (
    <div className="max-w-3xl space-y-6" style={c.wrap}>
      <div>
        <h1 className="text-2xl font-bold" style={{ color: c.ink }}>{tws ? "What's new at TWS" : "What's new in the Hub"}</h1>
        <p className="text-sm mt-1" style={{ color: c.muted }}>
          What&apos;s been added, newest first{tws ? "" : ", for the parts of the Hub you use"}. You also get it by email on Mondays (change that in <Link href="/notifications?tab=settings" className="underline">My notifications</Link>).
        </p>
      </div>
      {data.notes.length === 0 && <div className="rounded-xl border p-5 text-sm" style={{ ...c.card, color: c.muted }}>Nothing yet. New things show here as they&apos;re added.</div>}
      {[...weeks].map(([week, notes]) => (
        <section key={week} className="space-y-3" aria-label={`Week of ${weekLabel(week)}`}>
          <h2 className="text-[11px] uppercase tracking-[0.2em] font-semibold" style={{ color: c.label }}>Week of {weekLabel(week)}</h2>
          <ul className="rounded-xl border divide-y" style={c.card}>
            {[...notes].sort((a, b) => AREAS.findIndex(x => x.key === a.area) - AREAS.findIndex(x => x.key === b.area)).map(n => {
              const area = AREAS.find(a => a.key === n.area);
              return (
                <li key={n.id} className="px-4 py-3 flex gap-3" style={{ borderColor: tws ? "#E2DCD0" : "var(--psg-card-border)" }}>
                  {!tws && <span aria-hidden="true" className="mt-1.5 w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: area?.dot ?? "#AEB7E0" }} />}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold" style={{ color: c.ink }}>{n.title}</span>
                      {isNew(n) && <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded" style={c.badge}>New</span>}
                      {!tws && <span className="text-xs" style={{ color: c.muted }}>{area?.label}</span>}
                    </div>
                    <p className="text-sm mt-0.5" style={{ color: c.body }}>{n.summary}</p>
                    {n.screenshotUrl && (
                      // eslint-disable-next-line @next/next/no-img-element -- our own screenshot, any size
                      <img src={n.screenshotUrl} alt="" className="mt-2 rounded border max-h-64 w-auto" style={{ borderColor: tws ? "#E2DCD0" : "var(--psg-card-border)" }} />
                    )}
                    <Link href={n.href} className="inline-block text-sm font-semibold mt-1 underline" style={{ color: c.link }}>Open it →</Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p className="text-sm" style={{ color: c.body }}>
        {tws ? <>Got an idea for the workshop? <Link href={data.roadmap} className="font-semibold underline" style={{ color: c.link }}>Add it to the TWS roadmap</Link>.</>
          : <>Spotted a problem or have an idea? <Link href="/helpdesk" className="font-semibold underline" style={{ color: c.link }}>Tell us in Help and ideas</Link>.</>}
      </p>
    </div>
  );
}
