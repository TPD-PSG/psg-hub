// Kit labels for rental units (10 Dec 2026), one label per unit, in two sizes for a label printer:
//   kit   – 50 × 25 mm asset tag for cases, fixtures and kit
//   cable – 60 × 20 mm cable wrap: goes round the cable and is sealed under clear heat-shrink; the
//           QR, code and name repeat three times round it so one always faces you
//   selflam – 40 × 75 mm self-laminating cable label, fed portrait: 40 mm along the cable, 75 mm round it. A
//           40 × 12 mm printed strip at the top with an 8 mm QR (scans on cables 12 mm across and up) and a
//           63 mm clear tail below that wraps over it to seal it, no heat gun
//   flag    – 40 × 80 mm flag label for thin cables: wraps once round and the two faces stick back to back,
//           so the 20 mm QR sits flat on a tab
// ?product=<id> for every unit of a product, or ?units=1,2,3; &size=kit|cable|selflam. The QR holds the unit's
// unit's web address (/k/<barcode>): a phone camera opens the unit, and the Hub's scanners read the barcode from it. PSG logo on all three.
import Link from "next/link";
import QRCode from "qrcode";
import { headers } from "next/headers";
import { kitLabelUrl } from "@/lib/rentals";
import { prisma } from "@/lib/prisma";
import { rentalsData } from "../../rentalsPage";
import PrintButton from "../../labels/PrintButton";
import { muted, pageHeader } from "@/lib/twsUi";

export const metadata = { title: "Kit labels" };

const SIZES = { kit: "Kit tag, 50 × 25 mm", cable: "Cable wrap, 60 × 20 mm (under clear heat-shrink)", selflam: "Self-laminating cable label, 40 × 75 mm (portrait), cables 12 mm+", flag: "Cable flag, 40 × 80 mm (portrait), thin cables" } as const;
type Size = keyof typeof SIZES;
const INK = "#000C3B";

type L = { id: number; barcode: string; serial: string | null; name: string; qr: string | null };

function KitTag({ l }: { l: L }) {
  return (
    <div className="kit-lbl" style={{ width: "50mm", height: "25mm", boxSizing: "border-box", padding: "1.5mm", display: "flex", gap: "1.5mm", alignItems: "center", background: "#fff", color: INK, fontFamily: "Arial, Helvetica, sans-serif", border: "0.3mm solid #ccc", overflow: "hidden" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a QR code drawn on the server */}
      {l.qr && <img src={l.qr} alt={`QR code for ${l.barcode}`} style={{ width: "22mm", height: "22mm", flexShrink: 0 }} />}
      <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: "0.6mm", alignSelf: "stretch", justifyContent: "space-between" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the PSG logo */}
        <img src="/psg-logo.png" alt="Production Solutions Group" style={{ height: "6.5mm", width: "auto", alignSelf: "flex-start" }} />
        <strong style={{ fontSize: "2.6mm", lineHeight: 1.1, overflowWrap: "anywhere", maxHeight: "8.6mm", overflow: "hidden" }}>{l.name}</strong>
        <span style={{ fontSize: "2.9mm", fontWeight: 800, fontFamily: "ui-monospace, monospace", whiteSpace: "nowrap" }}>{l.barcode}</span>
      </div>
    </div>
  );
}

function CableWrap({ l }: { l: L }) {
  // 60 mm round the cable × 20 mm along it, under clear heat-shrink. A QR curved round a thin cable
  // won't scan, so the QR, code and name repeat three times round the wrap (one always faces you),
  // with the PSG logo in a fourth panel. On thinner cables the wrap overlaps itself, which is fine.
  return (
    <div className="kit-lbl" style={{ width: "60mm", height: "20mm", boxSizing: "border-box", display: "flex", background: "#fff", color: INK, fontFamily: "Arial, Helvetica, sans-serif", border: "0.3mm solid #ccc", overflow: "hidden" }}>
      {[0, 1, 2].map(n => (
        <div key={n} style={{ width: "15mm", height: "20mm", boxSizing: "border-box", padding: "1mm 0.8mm", display: "flex", flexDirection: "column", alignItems: "center", gap: "0.5mm", overflow: "hidden", borderLeft: n ? "0.2mm dotted #ccc" : undefined }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a QR code drawn on the server */}
          {l.qr && <img src={l.qr} alt={n ? "" : `QR code for ${l.barcode}`} style={{ width: "10mm", height: "10mm" }} />}
          <span style={{ fontSize: "2mm", fontWeight: 800, fontFamily: "ui-monospace, monospace", whiteSpace: "nowrap" }}>{l.barcode}</span>
          <span style={{ fontSize: "1.7mm", fontWeight: 700, lineHeight: 1.1, textAlign: "center", overflowWrap: "anywhere", maxHeight: "3.8mm", overflow: "hidden" }}>{l.name}</span>
        </div>
      ))}
      <div style={{ width: "15mm", height: "20mm", boxSizing: "border-box", padding: "1mm", display: "flex", alignItems: "center", justifyContent: "center", borderLeft: "0.2mm dotted #ccc" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the PSG logo */}
        <img src="/psg-logo.png" alt="Production Solutions Group" style={{ width: "12.5mm", height: "auto" }} />
      </div>
    </div>
  );
}

function SelfLam({ l }: { l: L }) {
  // Portrait, as self-laminating stock feeds: 40 mm across (along the cable) × 75 mm down (round it). Only the
  // top 12 mm is printed: an 8 mm QR, the name and code, the logo, all reading along the cable. A QR bent round
  // a cable stops scanning once it curves too far, and an 8 mm one still scans on cables 12 mm across and up
  // (tested 10 Dec 2026); thinner cables take the flag label. The clear 63 mm tail wraps over the printed strip
  // and seals it. The dashed tail outline shows on screen only.
  return (
    <div className="kit-lbl" style={{ width: "40mm", height: "75mm", boxSizing: "border-box", display: "flex", flexDirection: "column", background: "#fff", color: INK, fontFamily: "Arial, Helvetica, sans-serif", border: "0.3mm solid #ccc", overflow: "hidden" }}>
      <div style={{ width: "40mm", height: "12mm", flexShrink: 0, boxSizing: "border-box", padding: "1.5mm 1.5mm 1.5mm 2mm", display: "flex", alignItems: "center", gap: "1.5mm", overflow: "hidden" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a QR code drawn on the server */}
        {l.qr && <img src={l.qr} alt={`QR code for ${l.barcode}`} style={{ width: "8mm", height: "8mm", flexShrink: 0 }} />}
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "0.4mm" }}>
          <strong style={{ fontSize: "1.9mm", lineHeight: 1.1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{l.name}</strong>
          <span style={{ fontSize: "2.6mm", fontWeight: 800, fontFamily: "ui-monospace, monospace", whiteSpace: "nowrap" }}>{l.barcode}</span>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- the PSG logo */}
        <img src="/psg-logo.png" alt="Production Solutions Group" style={{ height: "3.6mm", width: "auto", flexShrink: 0 }} />
      </div>
      <div className="selflam-tail print:hidden" style={{ flex: 1, margin: "1mm", border: "0.2mm dashed #bbb", borderRadius: "1mm", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "2mm", color: "#999", textAlign: "center", padding: "0 3mm" }}>Clear tail: wraps round the cable and over the printed strip</div>
    </div>
  );
}

function FlagFace({ l, flip }: { l: L; flip?: boolean }) {
  return (
    <div style={{ width: "40mm", height: "29mm", flexShrink: 0, boxSizing: "border-box", padding: "2mm", display: "flex", alignItems: "center", gap: "2mm", overflow: "hidden", transform: flip ? "rotate(180deg)" : undefined }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a QR code drawn on the server */}
      {l.qr && <img src={l.qr} alt={flip ? "" : `QR code for ${l.barcode}`} style={{ width: "20mm", height: "20mm", flexShrink: 0 }} />}
      <div style={{ flex: 1, minWidth: 0, alignSelf: "stretch", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "0.5mm", padding: "1mm 0" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the PSG logo */}
        <img src="/psg-logo.png" alt={flip ? "" : "Production Solutions Group"} style={{ height: "4mm", width: "auto", alignSelf: "flex-start" }} />
        <strong style={{ fontSize: "2.2mm", lineHeight: 1.1, overflowWrap: "anywhere", maxHeight: "9.7mm", overflow: "hidden" }}>{l.name}</strong>
        <span style={{ fontSize: "2.6mm", fontWeight: 800, fontFamily: "ui-monospace, monospace", whiteSpace: "nowrap" }}>{l.barcode}</span>
      </div>
    </div>
  );
}

function Flag({ l }: { l: L }) {
  // Flag label for thin cables (XLR, DMX, signal), where no QR wrapped round the cable will scan. Portrait,
  // 40 mm across (along the cable) × 80 mm down: two 29 mm faces with a 22 mm band between them. The band wraps
  // once round the cable and the two faces stick back to back, so the QR sits flat on both sides of a tab. The
  // top face is printed upside down so both faces read the right way up when the flag hangs below the cable.
  return (
    <div className="kit-lbl" style={{ width: "40mm", height: "80mm", boxSizing: "border-box", display: "flex", flexDirection: "column", background: "#fff", color: INK, fontFamily: "Arial, Helvetica, sans-serif", border: "0.3mm solid #ccc", overflow: "hidden" }}>
      <FlagFace l={l} flip />
      <div style={{ height: "22mm", flexShrink: 0, boxSizing: "border-box", borderTop: "0.2mm dashed #999", borderBottom: "0.2mm dashed #999", display: "flex", alignItems: "center", justifyContent: "center", gap: "1mm", flexDirection: "column" }}>
        <span style={{ fontSize: "2.4mm", fontWeight: 800, fontFamily: "ui-monospace, monospace" }}>{l.barcode}</span>
        <span className="print:hidden" style={{ fontSize: "1.8mm", color: "#999", textAlign: "center", padding: "0 3mm" }}>Wraps round the cable; the two faces stick back to back</span>
      </div>
      <FlagFace l={l} />
    </div>
  );
}

export default async function KitLabels({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ product?: string; units?: string; size?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const data = await rentalsData(slug); // staff of this rentals space only
  const space = data.space;
  const size: Size = sp.size === "cable" || sp.size === "selflam" || sp.size === "flag" ? sp.size : "kit";
  const productId = sp.product && /^\d+$/.test(sp.product) ? Number(sp.product) : null;
  const ids = (sp.units ?? "").split(",").map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 500);
  const units = productId || ids.length ? await prisma.rentalUnit.findMany({
    where: { product: { entityId: space.id }, status: { notIn: ["lost", "retired"] }, ...(productId ? { productId } : { id: { in: ids } }) },
    orderBy: [{ product: { name: "asc" } }, { barcode: "asc" }], take: 500,
    select: { id: true, barcode: true, serial: true, product: { select: { name: true } } },
  }) : [];
  const h = await headers();
  const base = process.env.NEXTAUTH_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  // The kit tag and cable flag (flat, room for it) take the stronger error correction; the small QRs that wrap
  // round a cable stay less dense so they still scan
  const labels: L[] = await Promise.all(units.map(async u => ({ id: u.id, barcode: u.barcode, serial: u.serial, name: u.product.name,
    qr: await QRCode.toDataURL(kitLabelUrl(base, u.barcode), { margin: 0, width: 300, errorCorrectionLevel: size === "kit" || size === "flag" ? "Q" : "M" }).catch(() => null) })));
  const query = productId ? `product=${productId}` : `units=${ids.join(",")}`;
  const product = productId ? units[0]?.product.name : null;
  return (
    <>
      <style>{`@media print { @page { size: ${size === "cable" ? "60mm 20mm" : size === "selflam" ? "40mm 75mm" : size === "flag" ? "40mm 80mm" : "50mm 25mm"}; margin: 0; } body { background: #fff !important; } .kit-sheet { padding: 0 !important; gap: 0 !important; } .kit-lbl { border: 0 !important; break-after: page; } .kit-lbl:last-child { break-after: auto; } }`}</style>
      <header style={pageHeader} className="px-4 sm:px-10 pt-5 pb-6 flex flex-col gap-2 print:hidden">
        <div className="text-[13px]" style={muted}><Link href={`/spaces/${slug}`} style={{ color: "var(--tws-accent-ink)" }}>{space.name}</Link> › <Link href={`/spaces/${slug}/kit${productId ? `?product=${productId}` : ""}`} style={{ color: "var(--tws-accent-ink)" }}>Kit</Link> › Labels</div>
        <h1 style={{ margin: 0, fontSize: 30, lineHeight: "36px", fontWeight: 800 }}>Kit labels{product ? `: ${product}` : ""}</h1>
        <span className="text-sm" style={muted}>{labels.length} label{labels.length === 1 ? "" : "s"}, one per unit · {SIZES[size]} · set the label printer to this size, no scaling. Scanning one finds the unit.</span>
        <div className="flex gap-3 flex-wrap items-center">
          <PrintButton />
          {(Object.keys(SIZES) as Size[]).filter(s => s !== size).map(s => <Link key={s} href={`?${query}&size=${s}`} className="text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }}>Switch to {SIZES[s]}</Link>)}
        </div>
      </header>
      <div className="kit-sheet px-4 sm:px-10 py-6 flex flex-wrap gap-4 print:p-0" style={{ overflowX: "auto" }}>
        {labels.length === 0 ? <p className="text-sm" style={muted}>No units to label.</p>
          : labels.map(l => size === "cable" ? <CableWrap key={l.id} l={l} /> : size === "selflam" ? <SelfLam key={l.id} l={l} /> : size === "flag" ? <Flag key={l.id} l={l} /> : <KitTag key={l.id} l={l} />)}
      </div>
    </>
  );
}
