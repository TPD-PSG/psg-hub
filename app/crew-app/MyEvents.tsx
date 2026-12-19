"use client";

// Events stage 3.2 (19 Dec 2026): events with a run sheet sent to this crew member's phone, on the crew app home.
import { useEffect, useState } from "react";
import Link from "next/link";
import { crewUi } from "./CrewAppShell";

type E = { id: number; name: string; where: string | null; nextDay: string | null; today: boolean; sheets: number };
const day = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export default function MyEvents() {
  const [list, setList] = useState<E[]>([]);
  useEffect(() => {
    queueMicrotask(() => { try { const raw = localStorage.getItem("psg-crew-events"); if (raw) setList(JSON.parse(raw)); } catch { /* nothing saved */ } });
    fetch("/api/crew-app/events").then(r => (r.ok ? r.json() : null)).then(j => { if (j?.events) { setList(j.events); try { localStorage.setItem("psg-crew-events", JSON.stringify(j.events)); } catch { /* */ } } }).catch(() => null);
  }, []);
  if (!list.length) return null;
  return (
    <section aria-label="Your events" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <p style={crewUi.label}>Your events: run sheets</p>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>{list.map(e => (
        <li key={e.id} style={{ ...crewUi.card, borderColor: e.today ? crewUi.navy : undefined }}>
          <Link href={`/crew-app/event/${e.id}`} style={{ color: crewUi.navy, fontWeight: 700, fontSize: 17 }}>{e.name}</Link>
          <p style={{ margin: "4px 0 0", fontSize: 14, ...crewUi.muted }}>{[e.where, e.today ? "Run sheet for today" : e.nextDay ? `Next run sheet ${day(e.nextDay)}` : `${e.sheets} run sheet${e.sheets === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}</p>
        </li>
      ))}</ul>
    </section>
  );
}
