// Assets (15 Dec 2026): QR labels for assets, the same 50 × 25 mm tag as Kit and stock (Toby). The
// QR holds /k/<number>, so a phone camera opens the asset. TWS assets carry the TWS logo.
// ?ids=1,2,3 or ?numbers=A-0001,A-0002
import Link from "next/link";
import QRCode from "qrcode";
import { headers } from "next/headers";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { kitLabelUrl } from "@/lib/rentals";
import { spaceLogoUrl } from "@/lib/entities";
import { KIT_TAG_PRINT_CSS, KitTag } from "@/components/KitTag";
import { icSettings } from "@/lib/intercompany";
import PrintButton from "@/app/spaces/[slug]/labels/PrintButton";

export const metadata = { title: "Asset labels · PSG Hub" };

export default async function AssetLabels({ searchParams }: { searchParams: Promise<{ ids?: string; numbers?: string }> }) {
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;
  if (role !== "admin" && role !== "member") return <p className="text-sm p-6" style={{ color: "var(--psg-muted)" }}>Asset labels are for PSG and TWS staff.</p>;
  const sp = await searchParams;
  const ids = (sp.ids ?? "").split(",").map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 500);
  const numbers = (sp.numbers ?? "").split(",").map(s => s.trim().toUpperCase()).filter(Boolean).slice(0, 500);
  const assets = ids.length || numbers.length ? await prisma.asset.findMany({
    where: ids.length ? { id: { in: ids } } : { number: { in: numbers } }, orderBy: { number: "asc" },
    select: { id: true, number: true, name: true, entity: { select: { id: true, name: true, slug: true, logoMime: true, updatedAt: true } } },
  }) : [];
  const tws = (await icSettings().catch(() => null))?.twsEntityId;
  const h = await headers();
  const base = process.env.NEXTAUTH_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const labels = await Promise.all(assets.map(async a => {
    const isTws = a.entity.id === tws || /workshop stoke/i.test(a.entity.name);
    const logo = isTws ? spaceLogoUrl(a.entity) : null;
    return { ...a, logo: logo ?? "/psg-logo.png", logoAlt: logo ? a.entity.name : "Production Solutions Group", qr: await QRCode.toDataURL(kitLabelUrl(base, a.number), { margin: 0, width: 300, errorCorrectionLevel: "Q" }).catch(() => null) };
  }));
  return (
    <>
      <style>{KIT_TAG_PRINT_CSS}</style>
      <header className="flex flex-col gap-2 pb-4 print:hidden">
        <div className="text-[13px]" style={{ color: "var(--psg-muted)" }}><Link href="/assets" style={{ color: "#C9D2F0" }}>Assets</Link> › Labels</div>
        <h1 className="text-2xl font-bold text-white m-0">Asset labels</h1>
        <span className="text-sm" style={{ color: "var(--psg-muted)" }}>{labels.length} label{labels.length === 1 ? "" : "s"} · kit tag, 50 × 25 mm, the same as Kit and stock · set the label printer to this size, no scaling. Scanning one opens the asset.</span>
        <div><PrintButton /></div>
      </header>
      <div className="kit-sheet flex flex-wrap gap-4 print:p-0" style={{ overflowX: "auto" }}>
        {labels.length === 0 ? <p className="text-sm" style={{ color: "var(--psg-muted)" }}>No assets to label.</p>
          : labels.map(l => <KitTag key={l.id} qr={l.qr} code={l.number} name={l.name} logo={l.logo} logoAlt={l.logoAlt} />)}
      </div>
    </>
  );
}
