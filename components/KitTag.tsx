// The 50 × 25 mm kit tag (10 Dec 2026), shared by Kit and stock and the Assets register (15 Dec 2026):
// QR on the left, logo, name and code on the right. Its QR holds /k/<code>, so a phone camera opens the
// unit or asset and the Hub's scanners read the code from it.
const INK = "#000C3B";

export function KitTag({ qr, code, name, logo = "/psg-logo.png", logoAlt = "Production Solutions Group" }: { qr: string | null; code: string; name: string; logo?: string; logoAlt?: string }) {
  return (
    <div className="kit-lbl" style={{ width: "50mm", height: "25mm", boxSizing: "border-box", padding: "1.5mm", display: "flex", gap: "1.5mm", alignItems: "center", background: "#fff", color: INK, fontFamily: "Arial, Helvetica, sans-serif", border: "0.3mm solid #ccc", overflow: "hidden" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a QR code drawn on the server */}
      {qr && <img src={qr} alt={`QR code for ${code}`} style={{ width: "22mm", height: "22mm", flexShrink: 0 }} />}
      <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: "0.6mm", alignSelf: "stretch", justifyContent: "space-between" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the company logo */}
        <img src={logo} alt={logoAlt} style={{ height: "6.5mm", width: "auto", maxWidth: "24mm", objectFit: "contain", alignSelf: "flex-start" }} />
        <strong style={{ fontSize: "2.6mm", lineHeight: 1.1, overflowWrap: "anywhere", maxHeight: "8.6mm", overflow: "hidden" }}>{name}</strong>
        <span style={{ fontSize: "2.9mm", fontWeight: 800, fontFamily: "ui-monospace, monospace", whiteSpace: "nowrap" }}>{code}</span>
      </div>
    </div>
  );
}

/** Print one tag per page at the label printer's 50 × 25 mm, no margins. */
export const KIT_TAG_PRINT_CSS = `@media print { @page { size: 50mm 25mm; margin: 0; } body { background: #fff !important; } .kit-sheet { padding: 0 !important; gap: 0 !important; } .kit-lbl { border: 0 !important; break-after: page; } .kit-lbl:last-child { break-after: auto; } }`;
