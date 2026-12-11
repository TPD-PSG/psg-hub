// Phone apps stage 7k (11 Dec 2026): QR labels for group site checks, 100 × 150 mm (one a label) or A4
// (one a page, landscape), like the storage labels. ?ids=1,2,3&size=small|a4 (no ids: every site check
// you can see). The QR opens the check's log form in the Hub; the PSG Hub app's scanner opens it in the
// app. Shown without the Hub's menus, so it prints clean.
import Link from "next/link";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { serverApi } from "@/lib/serverApi";
import type { ChecksPage } from "@/lib/hsChecks";
import PrintButton from "@/app/storage/labels/PrintButton";

export const metadata = { title: "Check labels · Health & Safety · PSG Hub" };

const SIZES = { small: "100 × 150 mm", a4: "A4 (landscape)" } as const;

export default async function CheckLabels({ searchParams }: { searchParams: Promise<{ ids?: string; size?: string }> }) {
  const sp = await searchParams;
  const size: keyof typeof SIZES = sp.size === "a4" ? "a4" : "small";
  const data = await serverApi<ChecksPage>("/api/hs/checks");
  if (!data || !("lines" in data)) return <p style={{ padding: 24 }}>Check labels are for PSG staff who can see the group&apos;s checks.</p>;
  const ids = (sp.ids ?? "").split(",").map(Number).filter(n => Number.isInteger(n) && n > 0);
  const companyName = new Map(data.companies.map(c => [c.code, c.name]));
  const checks = data.lines.filter(l => l.source === "site" && l.id != null && (!ids.length || ids.includes(l.id))).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 300);
  const h = await headers();
  const base = process.env.NEXTAUTH_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const labels = await Promise.all(checks.map(async c => ({ c, qr: await QRCode.toDataURL(`${base}/health-safety/checks/${c.id}?log=1`, { margin: 0, width: 360, errorCorrectionLevel: "Q" }).catch(() => null) })));
  const u = size === "a4" ? 1.9 : 1;
  const mm = (n: number) => `${(n * u).toFixed(2)}mm`;
  const back = ids.length === 1 ? `/health-safety/checks/${ids[0]}` : "/health-safety/checks";
  const q = ids.length ? `ids=${ids.join(",")}&` : "";
  return (
    <div style={{ background: "#fff", color: "#000C3B", minHeight: "100vh", fontFamily: "Arial, Helvetica, sans-serif" }}>
      <style>{`@media print { @page { size: ${size === "a4" ? "297mm 210mm" : "150mm 100mm"}; margin: ${size === "a4" ? "5mm" : "0"}; } .no-print { display: none !important; } .sheet { padding: 0 !important; gap: 0 !important; } .lbl { break-after: page; } .lbl:last-child { break-after: auto; } }`}</style>
      <header className="no-print" style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: 8, borderBottom: "1px solid #ddd" }}>
        <Link href={back} style={{ color: "#22307A", fontSize: 13 }}>← Back</Link>
        <h1 style={{ margin: 0, fontSize: 24 }}>Check labels</h1>
        <span style={{ fontSize: 13, color: "#555" }}>{labels.length} label{labels.length === 1 ? "" : "s"} · {SIZES[size]} · set the printer to this paper size, no scaling. Stick each one on the kit or where the check is done.</span>
        <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
          <PrintButton disabled={!labels.length} />
          {(Object.keys(SIZES) as (keyof typeof SIZES)[]).filter(s => s !== size).map(s => <Link key={s} href={`?${q}size=${s}`} style={{ color: "#22307A", fontWeight: 700, fontSize: 14 }}>Switch to {SIZES[s]}</Link>)}
        </div>
      </header>
      <div className="sheet" style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16, overflowX: "auto" }}>
        {labels.length === 0 && <p>No site checks to label.</p>}
        {labels.map(({ c, qr }) => (
          <div key={c.key} className="lbl" style={{ width: mm(150), height: mm(100), boxSizing: "border-box", border: `${mm(0.5)} solid #000C3B`, padding: mm(6), display: "grid", gridTemplateColumns: `${mm(52)} 1fr`, gap: mm(6), alignItems: "center", breakInside: "avoid" }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: mm(4) }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a QR code drawn on the server */}
              {qr ? <img src={qr} alt={`QR code for ${c.name}`} style={{ width: mm(52), height: mm(52) }} /> : <span />}
              {/* eslint-disable-next-line @next/next/no-img-element -- the PSG logo */}
              <img src="/psg-logo.png" alt="Production Solutions Group" style={{ width: mm(40), height: "auto" }} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: mm(1.5), minWidth: 0 }}>
              <span style={{ fontSize: mm(4.6), fontWeight: 700 }}>{companyName.get(c.company) ?? c.company}</span>
              <span style={{ fontSize: mm(8), fontWeight: 800, overflowWrap: "anywhere", lineHeight: 1.1 }}>{c.name}</span>
              <span style={{ fontSize: mm(4.6) }}>{[c.place, c.often].filter(Boolean).join(" · ")}</span>
              <span style={{ fontSize: mm(4), marginTop: mm(2) }}>Scan to log this check: PSG Hub app or your phone&apos;s camera.</span>
              <span style={{ fontSize: mm(3.2), letterSpacing: "0.2em", marginTop: mm(1) }}>{`PSG HEALTH & SAFETY · CHECK ${c.id}`}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
