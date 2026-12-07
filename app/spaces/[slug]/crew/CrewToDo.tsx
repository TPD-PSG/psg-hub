"use client";

// Crewing in the Rentals & Crew space (7 Dec 2026): the first tab of the space's Crew page. What needs
// doing on crew bookings (places to fill, no answer yet, info packs to send), clashes this week,
// sign-ups and crew expenses waiting, and who's working this week, with links to the crewing pages.
import { useEffect, useState } from "react";
import Link from "next/link";
import { card, h2, muted, link, caps } from "@/lib/twsUi";
import { spaceCrewHref } from "@/lib/crewAppCore";

type Home = {
  today: string; week: string[];
  open: { planId: number; name: string; first: string | null; open: number }[];
  waiting: { planId: number; plan: string; pickId: number; name: string; status: string; toldAt: string | null }[];
  packs: { planId: number; plan: string; first: string | null; people: string[] }[];
  clashes: { person: string; date: string; what: string[] }[];
  working: { name: string; type: string; jobs: { label: string; sub: string | null; href: string | null; status: string; days: string[] }[] }[];
  signups: number; expenses: number;
};

const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const STATUS: Record<string, string> = { pencil: "Pencil", confirmed: "Confirmed", sheet_sent: "Sheet sent", times_confirmed: "Times confirmed" };
const TYPE: Record<string, string> = { freelancer: "Freelancer", crew: "Crew", staff: "Staff" };
const row: React.CSSProperties = { borderBottom: "1px solid var(--tws-line)" };

export const CREWING_LINKS = [
  { href: "/crew/bookings", label: "Crew bookings" }, { href: "/crew/bookings/grid", label: "Crew grid" },
  { href: "/crew", label: "Crew directory" }, { href: "/crew?signups=1", label: "Sign-ups" },
  { href: "/crew/rates", label: "Pay rates and IR35" }, { href: "/crew-expenses", label: "Crew expenses" },
];

export default function CrewToDo({ slug }: { slug: string }) {
  const [d, setD] = useState<Home | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    fetch(`/api/spaces/${slug}/rentals/crew/home`).then(r => (r.ok ? r.json() : Promise.reject())).then(setD).catch(() => setErr(true));
  }, [slug]);

  if (err) return <p className="text-sm" style={muted}>Couldn&apos;t load the crewing to-dos. Try again in a moment.</p>;
  if (!d) return <p className="text-sm" style={muted}>Loading the crewing to-dos…</p>;

  // Every crewing link stays inside the space
  const base = `/spaces/${slug}`;
  const hx = (href: string) => spaceCrewHref(base, href);
  const openN = d.open.reduce((a, x) => a + x.open, 0), packN = d.packs.reduce((a, x) => a + x.people.length, 0);
  const tile = (label: string, value: number, line: string, href: string) => (
    <Link href={href} style={{ ...card, padding: 18, textDecoration: "none", color: "var(--tws-ink)" }} className="flex flex-col gap-1 min-w-0">
      <span style={caps}>{label}</span>
      <span style={{ fontSize: 32, fontWeight: 800, lineHeight: "38px", color: value ? "var(--tws-ink)" : "var(--tws-muted)" }}>{value}</span>
      <span className="text-sm" style={muted}>{line}</span>
    </Link>
  );
  const section = (title: string, empty: string, items: React.ReactNode[], label = title) => (
    <section style={card} className="flex flex-col gap-2 min-w-0" aria-label={label}>
      <h2 style={h2}>{title}</h2>
      {items.length === 0 ? <p className="text-sm" style={muted}>{empty}</p> : <ul className="flex flex-col">{items}</ul>}
    </section>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
        {tile("Places to fill", openN, `on ${d.open.length} booking${d.open.length === 1 ? "" : "s"}`, hx("/crew/bookings"))}
        {tile("No answer yet", d.waiting.length, "told, not answered", hx("/crew/bookings"))}
        {tile("Info packs to send", packN, "confirmed, job within 2 weeks", hx("/crew/bookings"))}
        {tile("Clashes this week", d.clashes.length, "on the crew grid", hx("/crew/bookings/grid"))}
        {tile("Sign-ups waiting", d.signups, "to approve", hx("/crew?signups=1"))}
        {tile("Crew expenses", d.expenses, "waiting for approval", hx("/crew-expenses"))}
      </div>

      <nav aria-label="Crewing pages" className="flex gap-x-4 gap-y-2 flex-wrap text-sm">
        {CREWING_LINKS.map(l => <Link key={l.href} href={hx(l.href)} style={link}>{l.label}</Link>)}
      </nav>

      <div className="grid gap-6 lg:grid-cols-2">
        {section("Places to fill", "Every place on the bookings coming up is filled.", d.open.map(o => (
          <li key={o.planId} style={row} className="py-2.5 flex justify-between gap-3 flex-wrap">
            <Link href={hx(`/crew/bookings/${o.planId}#people`)} style={link}>{o.name}</Link>
            <span className="text-sm" style={muted}>{o.first ? `from ${day(o.first)} · ` : ""}{o.open} to fill</span>
          </li>
        )))}
        {section("No answer yet", "Everyone told has answered.", d.waiting.map(w => (
          <li key={w.pickId} style={row} className="py-2.5 flex justify-between gap-3 flex-wrap">
            <span><span className="font-semibold">{w.name}</span> <span style={muted}>· {STATUS[w.status] ?? w.status} · </span><Link href={hx(`/crew/bookings/${w.planId}#people`)} style={link}>{w.plan}</Link></span>
            <span className="text-sm" style={muted}>{w.toldAt ? `told ${new Date(w.toldAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}</span>
          </li>
        )))}
        {section("Info packs to send", "No confirmed people waiting for an info pack.", d.packs.map(p => (
          <li key={p.planId} style={row} className="py-2.5 flex flex-col gap-0.5">
            <span className="flex justify-between gap-3 flex-wrap"><Link href={hx(`/crew/bookings/${p.planId}#people`)} style={link}>{p.plan}</Link><span className="text-sm" style={muted}>{p.first ? `from ${day(p.first)}` : ""}</span></span>
            <span className="text-sm" style={muted}>{p.people.join(", ")}</span>
          </li>
        )))}
        {section("Clashes this week", "No clashes this week.", d.clashes.map(c => (
          <li key={`${c.person}${c.date}`} style={row} className="py-2.5 text-sm"><span className="font-semibold">{c.person}</span> <span style={muted}>· {day(c.date)} · {c.what.join(" and ")}</span></li>
        )))}
      </div>

      {section(`Working this week (${day(d.week[0])} to ${day(d.week[6])})`, "Nobody is on a crew booking this week.", d.working.map(w => (
        <li key={w.name} style={row} className="py-2.5 flex flex-col gap-0.5">
          <span><span className="font-semibold">{w.name}</span> <span className="text-sm" style={muted}>· {TYPE[w.type] ?? w.type}</span></span>
          {w.jobs.map((j, i) => (
            <span key={i} className="text-sm">
              {j.href ? <Link href={hx(j.href)} style={link}>{j.label}</Link> : <span>{j.label}</span>}
              <span style={muted}>{j.sub ? ` · ${j.sub}` : ""} · {STATUS[j.status] ?? j.status} · {j.days.map(day).join(", ")}</span>
            </span>
          ))}
        </li>
      )), "Working this week")}
    </div>
  );
}
