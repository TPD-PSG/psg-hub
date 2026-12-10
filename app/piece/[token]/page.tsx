// A scenery label's QR page (10 Dec 2026): no login. Anyone who scans a piece's label (crew, venue,
// riggers, fire officers) sees the piece, its build and assembly drawings, its safety certificates
// (rigging, fire safety, and the build's flame-retardant certificates) and who to contact: the build's
// project manager. Only sections with something in them show. Signed-in staff also get a link to the
// piece in the Hub. The random token in the address is the key; references stay private.
import Link from "next/link";
import { auth } from "@/auth";
import { piecePublicView, type PieceFileKind } from "@/lib/piecePublic";
import { fmtDate } from "@/lib/format";

export const metadata = { title: "Scenery piece", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const INK = "#16181d", MUTED = "#626877", LINE = "#e3e5ea", GROUND = "#eef0f3", RED = "#c8102e", OK = "#1f7a4d";
const SECTIONS: { kinds: PieceFileKind[]; title: string; note: string; cert?: boolean }[] = [
  { kinds: ["assembly"], title: "Assembly drawings", note: "How it goes together" },
  { kinds: ["drawing"], title: "Build drawings", note: "How it's made" },
  { kinds: ["rigging"], title: "Rigging certificates", note: "Load testing and rigging points", cert: true },
  { kinds: ["fire"], title: "Fire safety certificates", note: "Flame retardancy", cert: true },
];

const typeOf = (mime: string | null | undefined, name: string) => (mime === "application/pdf" || /\.pdf$/i.test(name) ? "PDF" : "IMG");
const clean = (name: string) => name.replace(/\.(pdf|jpe?g|png|webp)$/i, "");
const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

function FileCard({ url, name, mime, sub, expiresAt, expired, cert }: { url: string; name: string; mime?: string | null; sub?: string | null; expiresAt: Date | null; expired: boolean; cert?: boolean }) {
  const t = typeOf(mime, name);
  return (
    <a href={url} target="_blank" rel="noreferrer" className="pp-tap" style={{ display: "flex", gap: 14, alignItems: "center", minHeight: 64, padding: "12px 14px", background: "#fff", border: `1px solid ${LINE}`, borderRadius: 12, color: INK, textDecoration: "none" }}>
      <span aria-hidden style={{ flexShrink: 0, width: 42, height: 50, borderRadius: 6, background: t === "PDF" ? "#fdecee" : "#e9f1fb", color: t === "PDF" ? RED : "#1f5fa8", fontSize: 11, fontWeight: 800, letterSpacing: "0.04em", display: "flex", alignItems: "flex-end", justifyContent: "center", paddingBottom: 7, boxSizing: "border-box", position: "relative", overflow: "hidden" }}>
        <span style={{ position: "absolute", top: 0, right: 0, width: 12, height: 12, background: "#fff", borderBottomLeftRadius: 4 }} />{t}
      </span>
      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}>
        <strong style={{ fontSize: 16, lineHeight: 1.25, overflowWrap: "anywhere" }}>{clean(name)}</strong>
        {sub && <span style={{ fontSize: 13, color: MUTED }}>{sub}</span>}
        {cert && expiresAt && (
          <span style={{ alignSelf: "flex-start", fontSize: 12, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: expired ? "#fdecee" : "#e6f4ec", color: expired ? RED : OK }}>
            {expired ? `Expired ${fmtDate(expiresAt)}` : `Valid to ${fmtDate(expiresAt)}`}
          </span>
        )}
      </span>
      <span aria-hidden style={{ flexShrink: 0, fontSize: 22, color: MUTED }}>›</span>
    </a>
  );
}

export default async function PiecePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const v = await piecePublicView(token);
  const page: React.CSSProperties = { minHeight: "100vh", background: GROUND, color: INK, fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, Helvetica, sans-serif", boxSizing: "border-box", width: "100%", overflowX: "hidden" };
  const wrap: React.CSSProperties = { maxWidth: 640, margin: "0 auto", padding: "0 16px", boxSizing: "border-box" };
  if (!v) return (
    <main style={{ ...page, padding: "48px 0" }}><div style={wrap}>
      <div style={{ background: "#fff", borderRadius: 16, padding: 24, display: "flex", flexDirection: "column", gap: 8 }}>
        <h1 style={{ margin: 0, fontSize: 24 }}>This label isn&apos;t in use</h1>
        <p style={{ margin: 0, color: MUTED, lineHeight: 1.5 }}>The piece it belongs to has been removed, or the label is from an older print. Ask the workshop for a new label.</p>
      </div>
    </div></main>
  );
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;
  const staff = role === "admin" || role === "member";
  const pk = v.pkg;
  const accent = v.workshop.color ?? "#26282d";
  const facts = [
    pk?.weightKg != null ? { k: "Weight", v: `${pk.weightKg} kg`, sub: pk.weightNote, red: true } : null,
    pk?.loadingPosition ? { k: "Loading position", v: pk.loadingPosition, sub: pk.trailer } : null,
    pk?.itemNumber != null ? { k: "Item", v: String(pk.itemNumber), sub: null } : null,
  ].filter((x): x is { k: string; v: string; sub: string | null; red?: boolean } => !!x);
  const sections = SECTIONS.map(s => ({ ...s, files: v.files.filter(f => s.kinds.includes(f.kind)), build: s.kinds.includes("fire") ? v.buildCerts : [] }))
    .filter(s => s.files.length || s.build.length);
  const anyExpired = sections.some(s => s.cert && (s.files.some(f => f.expired) || s.build.some(c => c.expired)));
  const label: React.CSSProperties = { fontSize: 12, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: MUTED };
  const c = v.contact;
  const subject = encodeURIComponent(`${v.piece} · ${v.show ?? v.build}`);
  const btn = (solid: boolean): React.CSSProperties => ({ flex: "1 1 140px", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 48, padding: "0 16px", borderRadius: 999, fontSize: 16, fontWeight: 700, textDecoration: "none", border: `2px solid ${accent}`, background: solid ? accent : "#fff", color: solid ? "#fff" : accent });

  return (
    <main style={{ ...page, display: "flex", flexDirection: "column" }}>
      <style>{`.pp-tap{transition:border-color .15s,box-shadow .15s}.pp-tap:hover,.pp-tap:focus-visible{border-color:${accent};box-shadow:0 2px 10px rgba(0,0,0,.06)}`}</style>
      {/* Header: the workshop, then the piece */}
      <header style={{ background: "#fff", borderBottom: `6px solid ${accent}` }}>
        <div style={{ ...wrap, padding: "20px 16px 22px", display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: MUTED, minWidth: 0 }}>{v.workshop.name ?? "Scenery"}</span>
            {/* eslint-disable-next-line @next/next/no-img-element -- the workshop's logo, served without login for this page */}
            {v.workshop.hasLogo && <img src={`/api/piece-public/${token}/logo`} alt={v.workshop.name ?? ""} style={{ height: 40, width: "auto", maxWidth: 140, objectFit: "contain", flexShrink: 0 }} />}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={label}>Scenery piece</span>
            <h1 style={{ margin: 0, fontSize: "clamp(28px, 8vw, 40px)", lineHeight: 1.05, fontWeight: 900, letterSpacing: "-0.01em", textTransform: "uppercase", overflowWrap: "anywhere", textWrap: "balance" }}>{v.piece}</h1>
            <span style={{ fontSize: 17, fontWeight: 600 }}>{v.show ?? v.build}{v.show && v.show !== v.build ? <span style={{ fontWeight: 400, color: MUTED }}> · {v.build}</span> : null}</span>
          </div>
        </div>
      </header>

      <div style={{ ...wrap, width: "100%", flex: 1, padding: "18px 16px 32px", display: "flex", flexDirection: "column", gap: 22 }}>
        {facts.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(facts.length, 3)}, minmax(0, 1fr))`, gap: 10 }}>
            {facts.map(f => (
              <div key={f.k} style={{ background: "#fff", borderRadius: 12, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
                <span style={{ ...label, fontSize: 11 }}>{f.k}</span>
                <strong style={{ fontSize: f.red ? 26 : 20, lineHeight: 1.1, fontWeight: 900, color: f.red ? RED : INK, overflowWrap: "anywhere" }}>{f.v}</strong>
                {f.sub && <span style={{ fontSize: 12, fontWeight: 700, color: f.red ? RED : MUTED, textTransform: f.red ? "uppercase" : undefined }}>{f.sub}</span>}
              </div>
            ))}
          </div>
        )}

        {anyExpired && (
          <div role="note" style={{ background: "#fdecee", color: RED, borderRadius: 12, padding: "12px 14px", fontSize: 14, fontWeight: 700 }}>
            A certificate for this piece has expired. Check with {c?.name ?? v.workshop.name ?? "the workshop"} before use.
          </div>
        )}

        {sections.length === 0 ? (
          <p style={{ margin: 0, background: "#fff", borderRadius: 12, padding: "16px 14px", color: MUTED, lineHeight: 1.5 }}>No drawings or certificates have been added to this piece yet.</p>
        ) : sections.map(s => (
          <section key={s.title} aria-label={s.title} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>{s.title}</h2>
              <span style={{ fontSize: 13, color: MUTED }}>{s.note}</span>
            </div>
            {s.files.map(f => <FileCard key={f.id} url={f.url} name={f.name} mime={f.mime} expiresAt={f.expiresAt} expired={f.expired} cert={s.cert} />)}
            {s.build.length > 0 && <>
              {s.files.length > 0 && <span style={{ ...label, fontSize: 11, marginTop: 4 }}>For the whole build</span>}
              {s.build.map(b => <FileCard key={`b${b.id}`} url={b.url} name={b.title} sub={[b.standard, s.files.length ? null : "Covers the whole build"].filter(Boolean).join(" · ") || null} expiresAt={b.expiresAt} expired={b.expired} cert />)}
            </>}
          </section>
        ))}

        {/* Who to contact about this piece */}
        {c && (c.phone || c.email) && (
          <section aria-label="Contact" style={{ background: "#fff", borderRadius: 16, padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <span style={label}>Questions about this piece?</span>
              <strong style={{ fontSize: 19 }}>{c.name}</strong>
              <span style={{ fontSize: 14, color: MUTED }}>{c.role}{c.role !== "Workshop" && v.workshop.name ? ` · ${v.workshop.name}` : ""}</span>
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {c.phone && <a href={telHref(c.phone)} style={btn(true)}>Call</a>}
              {c.email && <a href={`mailto:${c.email}?subject=${subject}`} style={btn(!c.phone)}>Email</a>}
            </div>
            {c.phone && <span style={{ fontSize: 13, color: MUTED, textAlign: "center" }}>{c.phone}</span>}
          </section>
        )}

        {staff && v.workshop.slug && (
          <Link href={`/spaces/${v.workshop.slug}/jobs/${v.jobId}/stage/packaged#part-${v.partId}`} style={{ alignSelf: "center", fontWeight: 700, fontSize: 14, color: accent }}>Open this piece in the Hub ›</Link>
        )}
      </div>

      <footer style={{ borderTop: `1px solid ${LINE}`, background: "#fff" }}>
        <div style={{ ...wrap, padding: "16px 16px 28px", display: "flex", justifyContent: "center", alignItems: "center", gap: 8, fontSize: 13, color: MUTED, textAlign: "center" }}>
          Built by {v.workshop.name ?? "the workshop"}
        </div>
      </footer>
    </main>
  );
}
