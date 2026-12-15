// Assets (15 Dec 2026): QR labels for assets, the same 50 × 25 mm tag as Kit and stock (Toby). The
// QR holds /k/<number>, so a phone camera opens the asset. TWS assets carry the TWS logo.
// ?ids=1,2,3 or ?numbers=A-0001,A-0002; &sheet=l6011 for Avery L6011 silver labels, 27 to an A4 sheet, with
// &skip=n for a part-used sheet (15 Dec 2026, TWS).
import Link from "next/link";
import QRCode from "qrcode";
import { headers } from "next/headers";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { kitLabelUrl } from "@/lib/rentals";
import { spaceLogoUrl } from "@/lib/entities";
import { KIT_TAG_PRINT_CSS, KitTag } from "@/components/KitTag";
import { L6011Sheets } from "@/components/AveryL6011";
import { L6011_CSS, skipFrom } from "@/lib/averyL6011";
import { icSettings } from "@/lib/intercompany";
import PrintButton from "@/app/spaces/[slug]/labels/PrintButton";

export const metadata = { title: "Asset labels · PSG Hub" };

export default async function AssetLabels({ searchParams }: { searchParams: Promise<{ ids?: string; numbers?: string; sheet?: string; skip?: string }> }) {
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
  const avery = sp.sheet === "l6011", skip = skipFrom(sp.skip);
  const which = (a: boolean) => { const q = new URLSearchParams(); if (sp.ids) q.set("ids", sp.ids); if (sp.numbers) q.set("numbers", sp.numbers); if (a) q.set("sheet", "l6011"); return `/assets/labels?${q}`; };
  const tab = (on: boolean): React.CSSProperties => on ? { background: "#C9D2F0", color: "#000C3B" } : { border: "1px solid #22307A", color: "var(--psg-muted)" };
  return (
    <>
      <style>{avery ? L6011_CSS : KIT_TAG_PRINT_CSS}</style>
      <header className="flex flex-col gap-2 pb-4 print:hidden">
        <div className="text-[13px]" style={{ color: "var(--psg-muted)" }}><Link href="/assets" style={{ color: "#C9D2F0" }}>Assets</Link> › Labels</div>
        <h1 className="text-2xl font-bold text-white m-0">Asset labels</h1>
        <span className="text-sm" style={{ color: "var(--psg-muted)" }}>{labels.length} label{labels.length === 1 ? "" : "s"} · {avery ? "Avery L6011 silver labels, 27 to an A4 sheet · laser printer, print at 100% with no margins" : "kit tag, 50 × 25 mm, the same as Kit and stock · set the label printer to this size, no scaling"}. Scanning one opens the asset.</span>
        <div className="flex gap-2 flex-wrap items-center text-xs">
          <Link href={which(false)} className="px-2.5 py-1.5 rounded font-bold" style={tab(!avery)}>Label printer (50 × 25 mm)</Link>
          <Link href={which(true)} className="px-2.5 py-1.5 rounded font-bold" style={tab(avery)}>Avery L6011 (27 to a sheet)</Link>
          {avery && <form method="get" className="flex gap-1.5 items-center">
            {sp.ids && <input type="hidden" name="ids" value={sp.ids} />}
            {sp.numbers && <input type="hidden" name="numbers" value={sp.numbers} />}
            <input type="hidden" name="sheet" value="l6011" />
            <label htmlFor="skip" style={{ color: "var(--psg-muted)" }}>Labels already used on the sheet</label>
            <input id="skip" name="skip" type="number" min={0} max={26} defaultValue={skip || ""} placeholder="0" className="w-16 px-2 py-1 rounded" style={{ border: "1px solid #22307A", background: "transparent", color: "#fff" }} />
            <button type="submit" className="px-2.5 py-1.5 rounded font-bold" style={tab(false)}>Start after them</button>
          </form>}
        </div>
        <div><PrintButton /></div>
      </header>
      {avery && labels.length ? <L6011Sheets skip={skip} labels={labels.map(l => ({ key: l.id, qr: l.qr, code: l.number, name: l.name, logo: l.logo, logoAlt: l.logoAlt }))} /> : (
        <div className="kit-sheet flex flex-wrap gap-4 print:p-0" style={{ overflowX: "auto" }}>
          {labels.length === 0 ? <p className="text-sm" style={{ color: "var(--psg-muted)" }}>No assets to label.</p>
            : labels.map(l => <KitTag key={l.id} qr={l.qr} code={l.number} name={l.name} logo={l.logo} logoAlt={l.logoAlt} />)}
        </div>
      )}
    </>
  );
}
