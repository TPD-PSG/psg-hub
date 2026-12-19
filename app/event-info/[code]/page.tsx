// Events stage 3.7 (mock-up "Public info · Fieldguide later"): an event's public info page, no login: opening
// times, the site map, getting there and parking, FAQs and accessibility, and last-minute updates. Only published
// parts show, and only while the events team have the page switched on. Fieldguide replaces it once live.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { publicByCode } from "@/lib/eventPublic";

export const dynamic = "force-dynamic";
type P = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const p = await publicByCode((await params).code);
  return { title: p ? `${p.name}: visitor information` : "Event information", robots: { index: false, follow: false } };
}

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/London" });
const box: React.CSSProperties = { background: "#fff", border: "1px solid #dde1e7", borderRadius: 10, padding: "16px 18px" };
const h2: React.CSSProperties = { fontSize: 13, letterSpacing: "0.08em", textTransform: "uppercase", color: "#5b6573", margin: "0 0 8px" };
const para = (t: string) => t.split("\n").map((l, i) => <p key={i} style={{ margin: "0 0 6px", lineHeight: 1.5 }}>{l}</p>);

export default async function EventInfoPage({ params }: P) {
  const { code } = await params;
  const p = await publicByCode(code);
  if (!p) notFound();
  const nothing = !p.opening && !p.map && !p.travel && !p.faqs.length && !p.access && !p.updates.length;
  return (
    <main style={{ minHeight: "100vh", background: "#f4f6f9", color: "#18202b", font: "16px/1.4 system-ui, -apple-system, Segoe UI, sans-serif" }}>
      <div style={{ maxWidth: 760, margin: "0 auto", padding: "28px 16px 48px", display: "flex", flexDirection: "column", gap: 14 }}>
        <header>
          <p style={{ margin: 0, fontSize: 13, color: "#5b6573" }}>Visitor information</p>
          <h1 style={{ margin: "2px 0 4px", fontSize: 30, fontWeight: 800 }}>{p.name}</h1>
          <p style={{ margin: 0, color: "#3c4654" }}>{[p.dates, p.place].filter(Boolean).join(" · ")}</p>
        </header>
        {p.updates.length > 0 && (
          <section style={{ ...box, borderColor: "#e5a400", background: "#fffaf0" }} aria-label="Latest updates">
            <h2 style={h2}>Latest updates</h2>
            {p.updates.map(u => <div key={u.id} style={{ marginBottom: 8 }}><div style={{ fontSize: 12, color: "#7a5a00", fontWeight: 600 }}>{when(u.at)}</div><div style={{ lineHeight: 1.5 }}>{u.text}</div></div>)}
          </section>
        )}
        {p.opening && <section style={box} aria-label="Opening times"><h2 style={h2}>Opening times</h2>{para(p.opening)}</section>}
        {p.map && (
          <section style={box} aria-label="Site map">
            <h2 style={h2}>Site map</h2>
            {p.map.image
              // eslint-disable-next-line @next/next/no-img-element -- a stored document served by our own route, any size
              ? <a href={`/api/event-info/${code}/map`}><img src={`/api/event-info/${code}/map`} alt={`Site map of ${p.name}`} style={{ width: "100%", height: "auto", borderRadius: 6, border: "1px solid #dde1e7" }} /></a>
              : <a href={`/api/event-info/${code}/map`} style={{ color: "#0a5bd3", fontWeight: 600 }}>Open the site map (PDF)</a>}
          </section>
        )}
        {p.travel && <section style={box} aria-label="Getting there and parking"><h2 style={h2}>Getting there and parking</h2>{para(p.travel)}</section>}
        {(p.faqs.length > 0 || p.access) && (
          <section style={box} aria-label="FAQs and accessibility">
            <h2 style={h2}>FAQs and accessibility</h2>
            {p.access && <div style={{ marginBottom: 10 }}><div style={{ fontWeight: 700, marginBottom: 2 }}>Accessibility</div>{para(p.access)}</div>}
            {p.faqs.map((f, i) => <details key={i} style={{ borderTop: "1px solid #e8ebf0", padding: "8px 0" }}><summary style={{ fontWeight: 600, cursor: "pointer" }}>{f.q}</summary><div style={{ marginTop: 6 }}>{para(f.a)}</div></details>)}
          </section>
        )}
        {nothing && <section style={box}><p style={{ margin: 0 }}>Information for visitors will be here soon.</p></section>}
      </div>
    </main>
  );
}
