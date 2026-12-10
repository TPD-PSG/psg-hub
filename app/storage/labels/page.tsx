// Storage, stage 4 (9 Dec 2026): QR labels for client items, 100 × 150 mm (one a label) or A4 (one a
// page, landscape). ?items=1,2,3&size=small|a4. The QR opens the item's page in the Hub; the code
// stays with the item for good. Shown without the Hub's menus, so it prints clean.
import Link from "next/link";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { storageViewer } from "@/lib/storageServer";
import PrintButton from "./PrintButton";

export const metadata = { title: "Storage labels · PSG Hub" };

const SIZES = { small: "100 × 150 mm", a4: "A4 (landscape)" } as const;

export default async function LabelsPage({ searchParams }: { searchParams: Promise<{ items?: string; size?: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return <p style={{ padding: 24 }}>Storage labels are for PSG staff with Storage.</p>;
  const sp = await searchParams;
  const size: keyof typeof SIZES = sp.size === "a4" ? "a4" : "small";
  const ids = (sp.items ?? "").split(",").map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 500);
  const items = ids.length ? await prisma.storageItem.findMany({
    where: { id: { in: ids } }, orderBy: { code: "asc" },
    select: { id: true, code: true, name: true, quantity: true, position: true, bookingId: true, space: { select: { code: true } }, booking: { select: { number: true, contactName: true, client: { select: { name: true } }, production: { select: { name: true } } } } },
  }) : [];
  const h = await headers();
  const base = process.env.NEXTAUTH_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const labels = await Promise.all(items.map(async i => ({ i, qr: await QRCode.toDataURL(`${base}/storage/items/${encodeURIComponent(i.code)}`, { margin: 0, width: 360, errorCorrectionLevel: "Q" }).catch(() => null) })));
  // 150 × 100 mm label (landscape); A4 scales the same layout up to 287 × 191 mm
  const u = size === "a4" ? 1.9 : 1;
  const mm = (n: number) => `${(n * u).toFixed(2)}mm`;
  const back = items[0] ? `/storage/bookings/${items[0].bookingId}` : "/storage/items";
  return (
    <div style={{ background: "#fff", color: "#000C3B", minHeight: "100vh", fontFamily: "Arial, Helvetica, sans-serif" }}>
      <style>{`@media print { @page { size: ${size === "a4" ? "297mm 210mm" : "150mm 100mm"}; margin: ${size === "a4" ? "5mm" : "0"}; } .no-print { display: none !important; } .sheet { padding: 0 !important; gap: 0 !important; } .lbl { break-after: page; } .lbl:last-child { break-after: auto; } }`}</style>
      <header className="no-print" style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: 8, borderBottom: "1px solid #ddd" }}>
        <Link href={back} style={{ color: "#22307A", fontSize: 13 }}>← Back</Link>
        <h1 style={{ margin: 0, fontSize: 24 }}>Storage labels</h1>
        <span style={{ fontSize: 13, color: "#555" }}>{labels.length} label{labels.length === 1 ? "" : "s"} · {SIZES[size]} · set the printer to this paper size, no scaling</span>
        <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
          <PrintButton disabled={!labels.length} />
          {(Object.keys(SIZES) as (keyof typeof SIZES)[]).filter(s => s !== size).map(s => <Link key={s} href={`?items=${ids.join(",")}&size=${s}`} style={{ color: "#22307A", fontWeight: 700, fontSize: 14 }}>Switch to {SIZES[s]}</Link>)}
        </div>
      </header>
      <div className="sheet" style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16, overflowX: "auto" }}>
        {labels.length === 0 && <p>No items picked.</p>}
        {labels.map(({ i, qr }) => (
          <div key={i.id} className="lbl" style={{ width: mm(150), height: mm(100), boxSizing: "border-box", border: `${mm(0.5)} solid #000C3B`, padding: mm(6), display: "grid", gridTemplateColumns: `${mm(52)} 1fr`, gap: mm(6), alignItems: "center", breakInside: "avoid" }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: mm(4) }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a QR code drawn on the server */}
              {qr ? <img src={qr} alt={`QR code for ${i.code}`} style={{ width: mm(52), height: mm(52) }} /> : <span />}
              {/* eslint-disable-next-line @next/next/no-img-element -- the PSG logo */}
              <img src="/psg-logo.png" alt="Production Solutions Group" style={{ width: mm(40), height: "auto" }} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: mm(1.5), minWidth: 0 }}>
              <strong style={{ fontSize: mm(11), lineHeight: 1, fontFamily: "monospace" }}>{i.code}</strong>
              <span style={{ fontSize: mm(4.6), fontWeight: 700 }}>{i.booking.client?.name ?? i.booking.contactName ?? i.booking.number}{i.booking.production ? ` · ${i.booking.production.name}` : ""}</span>
              <span style={{ fontSize: mm(6), fontWeight: 800, overflowWrap: "anywhere", lineHeight: 1.1 }}>{i.name}{i.quantity > 1 ? ` × ${i.quantity}` : ""}</span>
              <span style={{ fontSize: mm(4.6) }}>{[i.space?.code, i.position].filter(Boolean).join(" · ")}</span>
              <span style={{ fontSize: mm(3.2), letterSpacing: "0.2em", marginTop: mm(2) }}>PSG STORAGE · {i.booking.number}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
