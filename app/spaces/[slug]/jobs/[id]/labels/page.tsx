// Scenery labels for a build's pieces (TWS stage rework step 5) in the workshop's template:
// landscape with ruled boxes. Top: the production artwork, and the production name in big bold
// capitals with a second line (e.g. UK TOUR). Middle: the piece, very large. Bottom: WEIGHT in big
// red with its note, LOADING POSITION (and trailer), the workshop's logo. ?size=a4|small (100×150mm),
// ?pieces=1,2 for some pieces (else every piece with packaging). One label per piece.
import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { pieceTokens, piecePublicUrl } from "@/lib/piecePublic";
import { workerFor } from "@/lib/pieceServer";
import { packagesView } from "@/lib/packageServer";
import { labelFor, labelSize, LABEL_SIZES, type LabelInfo } from "@/lib/packaging";
import { muted, pageHeader } from "@/lib/twsUi";
import PrintScenery from "./PrintScenery";

export const metadata = { title: "Scenery labels" };

const RED = "#d40000", INK = "#000";

function Label({ l, u, artworkUrl, logoUrl, workshop, qr }: { l: LabelInfo; u: number; artworkUrl: string | null; logoUrl: string | null; workshop: string | null; qr: string | null }) {
  const mm = (n: number) => `${(n * u).toFixed(2)}mm`;
  const line = `${mm(0.6)} solid ${INK}`;
  const pieceSize = Math.min(34, Math.max(12, 520 / Math.max(l.piece.length, 6)));
  const titleSize = Math.min(20, Math.max(9, 300 / Math.max(l.title.length, 6)));
  const cell: React.CSSProperties = { border: line, display: "flex", flexDirection: "column", justifyContent: "center", padding: mm(3), minWidth: 0, overflow: "hidden" };
  const small: React.CSSProperties = { fontSize: mm(5.5), fontWeight: 800, letterSpacing: "0.04em" };
  return (
    <div className="tws-scenery-label" style={{ width: mm(287), height: mm(200), boxSizing: "border-box", display: "grid", gridTemplateRows: "30% 40% 30%", background: "#fff", color: INK, fontFamily: "Arial, Helvetica, sans-serif", border: line, breakAfter: "page", breakInside: "avoid" }}>
      <div style={{ display: "grid", gridTemplateColumns: "50% 50%" }}>
        <div style={{ ...cell, alignItems: "center", padding: mm(2) }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- the build's artwork, served by the Hub */}
          {artworkUrl ? <img src={artworkUrl} alt="Project logo" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} /> : <span style={{ ...small, color: "#888" }}>ARTWORK</span>}
        </div>
        <div style={{ ...cell, alignItems: "center", textAlign: "center" }}>
          <strong style={{ fontSize: mm(titleSize), lineHeight: 1.05, fontWeight: 900 }}>{l.title}</strong>
          {l.subtitle && <span style={{ fontSize: mm(9), fontWeight: 800, marginTop: mm(2) }}>{l.subtitle}</span>}
        </div>
      </div>
      <div style={{ ...cell, alignItems: "center", textAlign: "center", position: "relative" }}>
        <strong style={{ fontSize: mm(pieceSize), lineHeight: 1.05, fontWeight: 900, overflowWrap: "anywhere" }}>{l.piece}</strong>
        {l.itemNumber && <span style={{ ...small, position: "absolute", right: mm(3), bottom: mm(2) }}>ITEM {l.itemNumber}</span>}
      </div>
      {/* Bottom: weight, loading position, the QR in its own square box (scan it for the piece's drawings
          and safety certificates; the TWS Hub app reads it to mark the piece loaded), the workshop's logo */}
      <div style={{ display: "grid", gridTemplateColumns: qr ? `27% 1fr ${mm(60)} 22%` : "40% 35% 25%" }}>
        <div style={cell}>
          <span style={small}>WEIGHT:</span>
          <strong style={{ fontSize: mm(qr ? 13 : 15), overflowWrap: "anywhere", color: RED, fontWeight: 900, lineHeight: 1.1 }}>{l.weight || "–"}</strong>
          {l.weightNote && <span style={{ fontSize: mm(4.5), color: RED, fontWeight: 800 }}>{l.weightNote}</span>}
        </div>
        <div style={cell}>
          <span style={small}>LOADING POSITION:</span>
          <strong style={{ fontSize: mm(11), fontWeight: 900, lineHeight: 1.1, overflowWrap: "anywhere" }}>{l.loadingPosition ?? ""}</strong>
          {l.trailer && <span style={{ ...small, marginTop: mm(1) }}>TRAILER {l.trailer}</span>}
        </div>
        {qr && (
          <div style={{ ...cell, alignItems: "center", justifyContent: "center", gap: mm(1.5), padding: mm(3) }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a QR code drawn on the server */}
            <img src={qr} alt="QR code" style={{ width: mm(44), height: mm(44), display: "block" }} />
            <span style={{ fontSize: mm(3), fontWeight: 800, letterSpacing: "0.04em", textAlign: "center", lineHeight: 1.15 }}>SCAN FOR DRAWINGS<br />&amp; SAFETY CERTS</span>
          </div>
        )}
        <div style={{ ...cell, alignItems: "center" }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- the workshop's logo, served by the Hub */}
          {logoUrl ? <img src={logoUrl} alt={workshop ?? "Workshop logo"} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} /> : <strong style={{ fontSize: mm(9) }}>{workshop ?? ""}</strong>}
        </div>
      </div>
    </div>
  );
}

export default async function SceneryLabelsPage({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ size?: string; pieces?: string }> }) {
  const { slug, id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const w = await workerFor(Number(id));
  if ("error" in w || w.job.slug !== slug) notFound();
  const data = await packagesView(w);
  const size = labelSize(sp.size);
  const want = sp.pieces ? new Set(sp.pieces.split(",").map(Number).filter(Boolean)) : null;
  const pieces = data.pieces.filter(p => p.pkg && (!want || want.has(p.id)));
  const job = { title: data.label?.title ?? w.job.title, subtitle: data.label?.subtitle ?? null };
  const h = await headers();
  const base = process.env.NEXTAUTH_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const tokens = await pieceTokens(pieces.map(p => p.id)); // each piece's no-login page: its drawings and safety certificates
  const labels = await Promise.all(pieces.map(async p => ({
    l: labelFor(job, { label: p.label, weightKg: p.pkg!.weightKg, weightNote: p.pkg!.weightNote, loadingPosition: p.pkg!.loadingPosition, trailer: p.pkg!.trailer, itemNumber: p.pkg!.itemNumber }), key: String(p.id),
    // Strong error correction so a scuffed or dirty label still scans: H (30% of the code can be lost) on A4, Q (25%)
    // on the smaller 100 × 150 mm label so its squares stay big enough to read
    qr: tokens.get(p.id) ? await QRCode.toDataURL(piecePublicUrl(base, tokens.get(p.id)!), { margin: 0, width: 400, errorCorrectionLevel: size === "a4" ? "H" : "Q" }).catch(() => null) : null,
  })));
  // A4 landscape is 297×210mm (287×200 inside a 5mm margin); 100×150mm scales the same layout down
  // (the small size scales by whichever of width or height is tighter: 146×96mm inside its margins)
  const u = size === "a4" ? 1 : Math.min(146 / 287, 96 / 200);
  const page = size === "a4" ? "297mm 210mm" : "150mm 100mm";
  const back = w.staff ? `/spaces/${slug}/jobs/${id}/stage/packaged` : `/spaces/${slug}/my-work`;
  return (
    <>
      <style>{`@media print { @page { size: ${page}; margin: ${size === "a4" ? "5mm" : "2mm"}; } body { background: #fff !important; } .tws-scenery-sheet { padding: 0 !important; gap: 0 !important; } .tws-scenery-label:last-child { break-after: auto !important; } }`}</style>
      <header style={pageHeader} className="px-4 sm:px-10 pt-5 pb-6 flex flex-col gap-2 print:hidden">
        <div className="text-[13px]" style={muted}><Link href={back} style={{ color: "var(--tws-accent-ink)" }}>{w.job.title}</Link> › Scenery labels</div>
        <h1 style={{ margin: 0, fontSize: 30, lineHeight: "36px", fontWeight: 800 }}>Scenery labels</h1>
        <span className="text-sm" style={muted}>{labels.length} label{labels.length === 1 ? "" : "s"}, one per piece · {LABEL_SIZES[size]} · set your printer to this paper size, landscape, no scaling</span>
        <div className="flex gap-3 flex-wrap items-center">
          <PrintScenery jobId={w.job.id} pieceIds={pieces.map(p => p.id)} />
          {(Object.keys(LABEL_SIZES) as (keyof typeof LABEL_SIZES)[]).filter(s => s !== size).map(s => <Link key={s} href={`?size=${s}${sp.pieces ? `&pieces=${sp.pieces}` : ""}`} className="text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }}>Switch to {LABEL_SIZES[s]}</Link>)}
        </div>
      </header>
      <div className="tws-scenery-sheet px-4 sm:px-10 py-6 flex flex-col gap-6 print:p-0" style={{ overflowX: "auto" }}>
        {labels.length === 0 ? <p className="text-sm" style={muted}>No pieces with packaging details yet: add them on the Packaged stage.</p>
          : labels.map(({ l, key, qr }) => <Label key={key} l={l} u={u} qr={qr} artworkUrl={data.label?.artworkUrl ?? null} logoUrl={data.label?.logoUrl ?? null} workshop={data.label?.workshop ?? null} />)}
      </div>
    </>
  );
}
