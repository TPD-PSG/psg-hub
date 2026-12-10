// Kit labels for rental units (10 Dec 2026), one label per unit, in two sizes for a label printer:
//   kit   – 50 × 25 mm asset tag for cases, fixtures and kit
//   cable – 75 × 25 mm cable flag: wraps once round the cable and sticks back to itself, so the
//           two 25 mm ends make a flat flag (QR one side, name and barcode the other)
// ?product=<id> for every unit of a product, or ?units=1,2,3; &size=kit|cable. The QR holds the unit's
// barcode, which the Hub's scanner and Kit search read. PSG logo on both.
import Link from "next/link";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { rentalsData } from "../../rentalsPage";
import PrintButton from "../../labels/PrintButton";
import { muted, pageHeader } from "@/lib/twsUi";

export const metadata = { title: "Kit labels" };

const SIZES = { kit: "Kit tag, 50 × 25 mm", cable: "Cable flag, 75 × 25 mm" } as const;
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

function CableFlag({ l }: { l: L }) {
  // 75 mm long: 25 mm flag face (QR) · 25 mm that wraps the cable · 25 mm flag face (logo, name, code)
  const face: React.CSSProperties = { width: "25mm", height: "25mm", boxSizing: "border-box", padding: "1.2mm", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "0.6mm", overflow: "hidden" };
  return (
    <div className="kit-lbl" style={{ width: "75mm", height: "25mm", boxSizing: "border-box", display: "flex", background: "#fff", color: INK, fontFamily: "Arial, Helvetica, sans-serif", border: "0.3mm solid #ccc" }}>
      <div style={face}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a QR code drawn on the server */}
        {l.qr && <img src={l.qr} alt={`QR code for ${l.barcode}`} style={{ width: "22mm", height: "22mm" }} />}
      </div>
      <div style={{ ...face, borderLeft: "0.3mm dashed #bbb", borderRight: "0.3mm dashed #bbb" }}>
        <span style={{ fontSize: "2mm", color: "#888", textAlign: "center", lineHeight: 1.3 }}>wraps round<br />the cable</span>
      </div>
      <div style={{ ...face, alignItems: "flex-start", textAlign: "left" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the PSG logo */}
        <img src="/psg-logo.png" alt="Production Solutions Group" style={{ height: "6mm", width: "auto" }} />
        <strong style={{ fontSize: "2.6mm", lineHeight: 1.1, overflowWrap: "anywhere", maxHeight: "8.6mm", overflow: "hidden" }}>{l.name}</strong>
        <span style={{ fontSize: "2.7mm", fontWeight: 800, fontFamily: "ui-monospace, monospace", overflowWrap: "anywhere" }}>{l.barcode}</span>
      </div>
    </div>
  );
}

export default async function KitLabels({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ product?: string; units?: string; size?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const data = await rentalsData(slug); // staff of this rentals space only
  const space = data.space;
  const size: Size = sp.size === "cable" ? "cable" : "kit";
  const productId = sp.product && /^\d+$/.test(sp.product) ? Number(sp.product) : null;
  const ids = (sp.units ?? "").split(",").map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 500);
  const units = productId || ids.length ? await prisma.rentalUnit.findMany({
    where: { product: { entityId: space.id }, status: { notIn: ["lost", "retired"] }, ...(productId ? { productId } : { id: { in: ids } }) },
    orderBy: [{ product: { name: "asc" } }, { barcode: "asc" }], take: 500,
    select: { id: true, barcode: true, serial: true, product: { select: { name: true } } },
  }) : [];
  const labels: L[] = await Promise.all(units.map(async u => ({ id: u.id, barcode: u.barcode, serial: u.serial, name: u.product.name,
    qr: await QRCode.toDataURL(u.barcode, { margin: 0, width: 300, errorCorrectionLevel: "Q" }).catch(() => null) })));
  const query = productId ? `product=${productId}` : `units=${ids.join(",")}`;
  const product = productId ? units[0]?.product.name : null;
  return (
    <>
      <style>{`@media print { @page { size: ${size === "cable" ? "75mm 25mm" : "50mm 25mm"}; margin: 0; } body { background: #fff !important; } .kit-sheet { padding: 0 !important; gap: 0 !important; } .kit-lbl { border: 0 !important; break-after: page; } .kit-lbl:last-child { break-after: auto; } }`}</style>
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
          : labels.map(l => size === "cable" ? <CableFlag key={l.id} l={l} /> : <KitTag key={l.id} l={l} />)}
      </div>
    </>
  );
}
