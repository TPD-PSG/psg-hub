"use client";

// Events stage 2.7: a proposal as the client will see it (mock-up "Proposal, as the client sees it"). The builder's
// Preview uses it now; the client's own link (stage 2.8) will too.
import { sectionHasContent, type Section } from "@/lib/eventProposalCore";

export type Library = { cases: { id: number; title: string; client: string | null; venue: string | null; audience: number | null; year: number | null; results: string | null }[]; cvs: { id: number; name: string; role: string | null; summary: string | null }[]; photos: { id: number; title: string; src: string }[] };
type P = { title: string; clientName: string; venue: string | null; eventDate: string | null; guests: number | null; sections: Section[] };

const NAVY = "#000c3b", BLUE = "#2b3ba8", TINT = "#eef1fb", MUTED = "#4a5280";
const caps = { fontFamily: "var(--nl-font-caps, 'Josefin Sans'), sans-serif", letterSpacing: "0.12em", textTransform: "uppercase" as const, fontSize: 12, color: MUTED };
const gbp = (n: number) => `£${n.toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;

// On the client's link (stage 2.8) the options can be chosen and "Accept and sign" opens the signing form; each
// section and option carries data-track-* so the page can count the time spent on it.
export default function ProposalView({ p, lib, chosen, onChoose, onAccept }: { p: P; lib: Library; chosen?: string | null; onChoose?: (name: string) => void; onAccept?: () => void }) {
  const date = p.eventDate ? new Date(`${p.eventDate}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : null;
  return (
    <div style={{ background: "#fff", color: NAVY, fontFamily: "var(--nl-font-body, Montserrat), sans-serif", borderTop: `6px solid ${BLUE}`, padding: 24, display: "flex", flexDirection: "column", gap: 28 }}>
      {p.sections.filter(sectionHasContent).map(s => {
        if (s.kind === "cover") return (
          <header key={s.id} data-track-section={s.id} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={caps}>A proposal for {p.clientName}</div>
            <h1 style={{ margin: 0, fontSize: 30, lineHeight: 1.15 }}>{p.title}</h1>
            <div style={{ color: MUTED }}>{[p.venue, date, p.guests ? `${p.guests.toLocaleString("en-GB")} guests` : null].filter(Boolean).join(" · ")}</div>
            {s.body && <p style={{ margin: "6px 0 0", whiteSpace: "pre-wrap" }}>{s.body}</p>}
          </header>
        );
        return (
          <section key={s.id} data-track-section={s.id} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>{s.kind === "prices" ? "Choose your option" : s.kind === "cases" ? "We have done this before" : s.kind === "team" ? "Your team" : s.title}</h2>
            {s.body && <p style={{ margin: 0, whiteSpace: "pre-wrap", lineHeight: 1.55 }}>{s.body}</p>}
            {s.images.length > 0 && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {s.images.map(id => { const ph = lib.photos.find(x => x.id === id); return ph ? <img key={id} src={ph.src} alt={ph.title} style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "cover", display: "block" }} /> : null; })}
              </div>
            )}
            {s.kind === "venue" && s.venues.map((v, i) => (
              <div key={i} style={{ background: TINT, padding: 12, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
                <strong style={{ gridColumn: "1 / -1" }}>{v.name}</strong>
                {v.capacity && <div><div style={caps}>Capacity</div>{v.capacity}</div>}
                {v.layout && <div><div style={caps}>Layout</div>{v.layout}</div>}
                {v.hold && <div><div style={caps}>Hold</div>{v.hold}</div>}
              </div>
            ))}
            {s.kind === "prices" && (
              <>
                <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(190px, 1fr))`, gap: 10 }}>
                  {s.options.map(o => (
                    <div key={o.name} data-track-option={o.name} style={{ border: `${o.recommended || chosen === o.name ? 3 : 1}px solid ${chosen === o.name ? NAVY : o.recommended ? BLUE : "#d5dbf0"}`, padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
                      {o.recommended && <div style={{ ...caps, color: BLUE }}>Most chosen</div>}
                      <strong style={{ fontSize: 18 }}>{o.name}</strong>
                      <div style={{ fontSize: 24, fontWeight: 800 }}>{o.price != null ? gbp(o.price) : "£[price]"}</div>
                      <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.5, flex: 1 }}>{o.items.map((it, i) => <li key={i}>{it}</li>)}</ul>
                      {(onChoose || chosen === o.name) && <button type="button" disabled={!onChoose} aria-pressed={chosen === o.name} onClick={() => onChoose?.(o.name)} style={{ marginTop: 4, padding: "10px 12px", fontWeight: 700, fontSize: 15, fontFamily: "inherit", border: `2px solid ${NAVY}`, background: chosen === o.name ? NAVY : "#fff", color: chosen === o.name ? "#fff" : NAVY, cursor: onChoose ? "pointer" : "default" }}>{chosen === o.name ? `✓ ${o.name} chosen` : `Choose ${o.name}`}</button>}
                    </div>
                  ))}
                </div>
                <p style={{ margin: 0, fontSize: 13, color: MUTED }}>Prices exclude VAT. Event management fee invoiced before the event, as set out in the terms.</p>
              </>
            )}
            {s.kind === "cases" && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
                {s.caseStudyIds.map(id => { const c = lib.cases.find(x => x.id === id); return c ? (
                  <div key={id} style={{ background: TINT, padding: 12 }}><strong>{c.title}</strong><div style={{ color: MUTED, fontSize: 14 }}>{[c.venue, c.year, c.audience ? `${c.audience.toLocaleString("en-GB")} people` : null].filter(Boolean).join(" · ")}</div>{c.results && <p style={{ margin: "6px 0 0", fontSize: 14 }}>{c.results}</p>}</div>
                ) : null; })}
              </div>
            )}
            {s.kind === "team" && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
                {s.team.map((t, i) => <div key={i}><strong>{t.name}</strong><div style={{ color: MUTED, fontSize: 14 }}>{t.role}</div></div>)}
                {s.cvIds.map(id => { const c = lib.cvs.find(x => x.id === id); return c && !s.team.some(t => t.name === c.name) ? <div key={`cv${id}`}><strong>{c.name}</strong><div style={{ color: MUTED, fontSize: 14 }}>{c.role}</div></div> : null; })}
              </div>
            )}
            {s.kind === "timeline" && (
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.max(1, Math.min(s.timeline.length, 6))}, minmax(0, 1fr))`, gap: 6 }}>
                {s.timeline.map((t, i) => <div key={i} style={{ borderTop: `3px solid ${BLUE}`, paddingTop: 6 }}><div style={caps}>{t.label}</div><strong>{t.when || "[date]"}</strong></div>)}
              </div>
            )}
            {s.kind === "terms" && (
              <div style={{ background: NAVY, color: "#fff", padding: 16, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
                <div style={{ flex: "1 1 240px" }}><strong>Ready to go ahead?</strong><div style={{ opacity: 0.85, marginTop: 4 }}>Choose an option, read the PSG Event T&amp;Cs and sign online.</div></div>
                {onAccept && <button type="button" onClick={onAccept} style={{ background: "#fff", color: NAVY, border: 0, padding: "12px 18px", fontWeight: 800, fontSize: 15, fontFamily: "inherit", cursor: "pointer" }}>Accept and sign</button>}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
