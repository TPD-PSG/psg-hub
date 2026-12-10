// A scenery label's QR page (10 Dec 2026): no login. Anyone who scans a piece's label (crew, venue,
// riggers, fire officers) sees the piece, its build and assembly drawings, and its safety certificates
// (rigging, fire safety, and the build's flame-retardant certificates). Signed-in staff also get a link
// to the piece in the Hub. The random token in the address is the key; references stay private.
import Link from "next/link";
import { auth } from "@/auth";
import { piecePublicView, type PieceFileKind } from "@/lib/piecePublic";
import { fmtDate } from "@/lib/format";

export const metadata = { title: "Scenery piece", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const INK = "#111", MUTED = "#5b6070", LINE = "#d9dce3", BAD = "#b00020", RED = "#d40000";
const SECTIONS: { kinds: PieceFileKind[]; title: string; empty: string }[] = [
  { kinds: ["assembly"], title: "Assembly drawings", empty: "No assembly drawings for this piece." },
  { kinds: ["drawing"], title: "Build drawings", empty: "No build drawings for this piece." },
  { kinds: ["rigging"], title: "Rigging certificates", empty: "No rigging certificates for this piece." },
  { kinds: ["fire"], title: "Fire safety certificates", empty: "No fire safety certificates for this piece." },
];

const card: React.CSSProperties = { minWidth: 0, boxSizing: "border-box", border: `1px solid ${LINE}`, borderRadius: 10, padding: 16, background: "#fff", display: "flex", flexDirection: "column", gap: 10 };
const h2: React.CSSProperties = { margin: 0, fontSize: 13, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: MUTED };

function FileRow({ url, name, expiresAt, expired, extra }: { url: string; name: string; expiresAt: Date | null; expired: boolean; extra?: string | null }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", minHeight: 48, padding: "8px 12px", border: `1px solid ${LINE}`, borderRadius: 8, color: INK, textDecoration: "none" }}>
      <span style={{ minWidth: 0, overflowWrap: "anywhere" }}><strong style={{ fontSize: 15 }}>{name}</strong>{extra ? <span style={{ display: "block", fontSize: 13, color: MUTED }}>{extra}</span> : null}</span>
      <span style={{ fontSize: 13, fontWeight: 700, flexShrink: 0, textAlign: "right", color: expired ? BAD : MUTED }}>{expiresAt ? `${expired ? "Expired" : "Valid to"} ${fmtDate(expiresAt)}` : "Open"}</span>
    </a>
  );
}

export default async function PiecePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const v = await piecePublicView(token);
  const page: React.CSSProperties = { minHeight: "100vh", background: "#f4f5f7", color: INK, fontFamily: "Arial, Helvetica, sans-serif", padding: "24px 16px 48px", boxSizing: "border-box", width: "100%", overflowX: "hidden" };
  if (!v) return (
    <main style={page}><div style={{ maxWidth: 640, margin: "0 auto", ...card }}>
      <h1 style={{ margin: 0, fontSize: 24 }}>This label isn&apos;t in use</h1>
      <p style={{ margin: 0, color: MUTED }}>The piece it belongs to has been removed, or the label is from an older print. Ask the workshop for a new label.</p>
    </div></main>
  );
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;
  const staff = role === "admin" || role === "member";
  const pk = v.pkg;
  return (
    <main style={page}>
      <div style={{ maxWidth: 640, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
        <header style={{ ...card, gap: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: MUTED }}>{v.workshop.name ?? "Scenery"}</span>
            {/* eslint-disable-next-line @next/next/no-img-element -- the workshop's logo, served without login for this page */}
            {v.workshop.hasLogo && <img src={`/api/piece-public/${token}/logo`} alt="" style={{ height: 36, width: "auto", maxWidth: 120, objectFit: "contain" }} />}
          </div>
          <h1 style={{ margin: 0, fontSize: 30, lineHeight: 1.1, fontWeight: 900, textTransform: "uppercase", overflowWrap: "anywhere" }}>{v.piece}</h1>
          <span style={{ fontSize: 16, fontWeight: 700 }}>{v.show ?? v.build}{v.show && v.show !== v.build ? <span style={{ fontWeight: 400, color: MUTED }}> · {v.build}</span> : null}</span>
          {pk && (pk.weightKg != null || pk.loadingPosition || pk.itemNumber != null) && (
            <dl style={{ display: "flex", flexWrap: "wrap", gap: "8px 24px", margin: "8px 0 0" }}>
              {pk.weightKg != null && <div><dt style={h2}>Weight</dt><dd style={{ margin: 0, fontSize: 22, fontWeight: 900, color: RED }}>{pk.weightKg} kg{pk.weightNote ? <span style={{ display: "block", fontSize: 12, fontWeight: 700 }}>{pk.weightNote}</span> : null}</dd></div>}
              {pk.loadingPosition && <div><dt style={h2}>Loading position</dt><dd style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>{pk.loadingPosition}{pk.trailer ? <span style={{ display: "block", fontSize: 13, fontWeight: 600 }}>{pk.trailer}</span> : null}</dd></div>}
              {pk.itemNumber != null && <div><dt style={h2}>Item</dt><dd style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>{pk.itemNumber}</dd></div>}
            </dl>
          )}
        </header>

        {SECTIONS.map(s => {
          const files = v.files.filter(f => s.kinds.includes(f.kind));
          const buildCerts = s.kinds.includes("fire") ? v.buildCerts : [];
          return (
            <section key={s.title} style={card} aria-label={s.title}>
              <h2 style={h2}>{s.title}</h2>
              {files.length === 0 && buildCerts.length === 0 && <p style={{ margin: 0, fontSize: 14, color: MUTED }}>{s.empty}</p>}
              {files.map(f => <FileRow key={f.id} url={f.url} name={f.name} expiresAt={f.expiresAt} expired={f.expired} />)}
              {buildCerts.length > 0 && <>
                <span style={{ fontSize: 13, color: MUTED, marginTop: files.length ? 6 : 0 }}>Flame-retardant certificates for the whole build:</span>
                {buildCerts.map(c => <FileRow key={`b${c.id}`} url={c.url} name={c.title} extra={c.standard} expiresAt={c.expiresAt} expired={c.expired} />)}
              </>}
            </section>
          );
        })}

        {staff && v.workshop.slug && <Link href={`/spaces/${v.workshop.slug}/jobs/${v.jobId}/stage/packaged#part-${v.partId}`} style={{ textAlign: "center", fontWeight: 700, color: INK }}>Open this piece in the Hub</Link>}
        <p style={{ margin: 0, fontSize: 12, color: MUTED, textAlign: "center" }}>Scanned from a scenery label. Questions about this piece: contact {v.workshop.name ?? "the workshop"}.</p>
      </div>
    </main>
  );
}
