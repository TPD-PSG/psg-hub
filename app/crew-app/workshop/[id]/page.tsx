"use client";

// Replacing TeamTrack, TWS stage part c (7 Dec 2026): a workshop job in the crew app, in TWS colours.
// The workshop is a fixed place with a standard day; no hotel. Drawings stay in their workshop My work.
import { use } from "react";
import Link from "next/link";
import { tws, twsCard, twsBadge, useWorkshopJobs } from "../../WorkshopJobs";

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const lbl: React.CSSProperties = { fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase", color: tws.timberInk, margin: "0 0 4px", fontWeight: 700 };

export default function WorkshopJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { jobs, err } = useWorkshopJobs();
  if (err && !jobs) return <div role="alert" style={{ ...twsCard, color: "#b91c1c" }}>{err}</div>;
  if (!jobs) return <p style={{ color: tws.muted }}>Loading…</p>;
  const j = jobs.find(x => String(x.id) === id);
  if (!j) return <div style={twsCard}><p style={{ margin: 0 }}>This workshop job isn&apos;t on your list any more.</p><Link href="/crew-app" style={{ color: tws.timberInk, fontWeight: 600 }}>← Back to shifts</Link></div>;
  const on = j.weeks.filter(w => w.status === "accepted"), days = on.reduce((s, w) => s + w.days, 0);
  const row = (k: string, v: React.ReactNode) => <div style={{ display: "flex", gap: 12 }}><span style={{ width: 90, flexShrink: 0, color: tws.muted, fontSize: 14 }}>{k}</span><span style={{ minWidth: 0 }}>{v}</span></div>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Link href="/crew-app" style={{ color: tws.timberInk, fontWeight: 600 }}>← My shifts</Link>
      <section style={{ ...twsCard, background: tws.steel, color: "#fff", borderTop: `4px solid ${tws.timber}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
          <p style={{ margin: 0, fontSize: 14, color: "#d9d4cb" }}>{on.length ? `You're booked ${days} day${days === 1 ? "" : "s"}` : "Offer waiting for your answer"}</p>
          <span style={{ ...twsBadge, background: tws.timber, color: tws.steel }}>TWS</span>
        </div>
        <h1 style={{ margin: 0, fontSize: 22 }}>{j.job.show ? `${j.job.show}: ` : ""}{j.job.title}</h1>
        <p style={{ margin: 0, color: "#d9d4cb" }}>{j.role}{j.youLead ? " · build lead" : ""} · {j.job.workshop}</p>
      </section>
      <section style={twsCard} aria-label="Your days">
        <p style={lbl}>Your days</p>
        {j.weeks.map(w => <p key={w.monday} style={{ margin: 0 }}><strong>{w.label}</strong> · {w.days} day{w.days === 1 ? "" : "s"} · <span style={{ color: w.status === "accepted" ? "#15803d" : w.status === "declined" ? "#b91c1c" : tws.timberInk }}>{w.status === "accepted" ? "booked" : w.status === "declined" ? "you can't" : "waiting for your answer"}</span></p>)}
        <p style={{ margin: 0, fontSize: 14, color: tws.muted }}>{j.day.start} to {j.day.end}, {j.day.lunchMinutes} minutes for lunch (unpaid). Monday to Friday; bank holidays are off.</p>
      </section>
      <section style={twsCard} aria-label="On the day">
        <p style={lbl}>On the day</p>
        {row("Report to", j.youLead ? "You're the build lead" : j.reportTo ? <>{j.reportTo.name} <span style={{ color: tws.muted }}>({j.reportTo.role})</span>{j.reportTo.phone ? <> · <a href={`tel:${j.reportTo.phone.replace(/\s+/g, "")}`} style={{ color: tws.timberInk }}>{j.reportTo.phone}</a></> : null}</> : "The workshop manager")}
        {row("Where", j.day.location || j.job.workshop)}
        {row("Bring", "Your own hand and power tools, steel toe boots and workwear")}
        {row("Hotel", "None: local workshop")}
        {j.notes && row("Notes", <span style={{ whiteSpace: "pre-wrap" }}>{j.notes}</span>)}
        {j.job.slug && row("Drawings", <a href={`/spaces/${j.job.slug}/my-work`} style={{ color: tws.timberInk, fontWeight: 600 }}>In your workshop My work</a>)}
      </section>
      <section style={twsCard} aria-label="Pay">
        <p style={lbl}>Pay</p>
        {row("Rate", j.pay.dayRate != null || j.pay.weekRate != null ? [j.pay.dayRate != null ? `${gbp(j.pay.dayRate)} a day` : "", j.pay.weekRate != null ? `${gbp(j.pay.weekRate)} a week` : ""].filter(Boolean).join(" or ") + " (TWS rate)" : "The workshop will confirm your rate")}
        {row("How", "Invoice TWS (not PSG) for this job")}
      </section>
      {j.team.length > 0 && (
        <section style={twsCard} aria-label="Who else is on">
          <p style={lbl}>Who else is on</p>
          {j.team.map((t, i) => <p key={i} style={{ margin: 0 }}>{t.name} <span style={{ color: tws.muted }}>· {t.role}</span></p>)}
        </section>
      )}
    </div>
  );
}
