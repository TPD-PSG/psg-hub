// Assets (15 Dec 2026): QR labels for assets, the same 50 × 25 mm tag as Kit and stock (Toby). The
// QR holds /k/<number>, so a phone camera opens the asset. TWS assets carry the TWS logo.
// ?ids=1,2,3 or ?numbers=A-0001,A-0002; &sheet=l6011 for Avery L6011 silver labels, 27 to an A4 sheet, with
// &skip=n for a part-used sheet (15 Dec 2026, TWS). &tape=24|18 for a Brother P-touch P700 on 24mm or
// 18mm TZe tape (16 Dec 2026, Toby).
import Link from "next/link";
import QRCode from "qrcode";
import { headers } from "next/headers";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { kitLabelUrl } from "@/lib/rentals";
import { KIT_TAG_PRINT_CSS, KitTag } from "@/components/KitTag";
import { L6011Sheets } from "@/components/AveryL6011";
import { PtouchTag, ptouchPrintCss, ptouchLength, isPtouchTape, type PtouchTape } from "@/components/PtouchTag";
import { L6011_CSS, skipFrom } from "@/lib/averyL6011";
import { icSettings } from "@/lib/intercompany";
import PrintButton from "@/app/spaces/[slug]/labels/PrintButton";

export const metadata = { title: "Asset labels · PSG Hub" };
// width ÷ height of the two label logos, for how long a P-touch label needs to be
const logoAspect = (src: string) => (src.includes("tws") ? 600 / 246 : 600 / 350);

export default async function AssetLabels({ searchParams }: { searchParams: Promise<{ ids?: string; numbers?: string; sheet?: string; skip?: string; tape?: string }> }) {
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
    // TWS's logo in greys with no background, so it prints on white labels and tape; PSG's letters without the
    // words under them, which are too small to print (16 Dec 2026, Toby)
    return { ...a, logo: isTws ? "/tws-logo-print.png" : "/psg-logo-mark.png", logoAlt: isTws ? a.entity.name : "Production Solutions Group", qr: await QRCode.toDataURL(kitLabelUrl(base, a.number), { margin: 0, width: 300, errorCorrectionLevel: "Q" }).catch(() => null) };
  }));
  const tape: PtouchTape | null = isPtouchTape(sp.tape) ? sp.tape : null;
  const avery = !tape && sp.sheet === "l6011", skip = skipFrom(sp.skip);
  const which = (a: boolean | PtouchTape) => { const q = new URLSearchParams(); if (sp.ids) q.set("ids", sp.ids); if (sp.numbers) q.set("numbers", sp.numbers); if (a === true) q.set("sheet", "l6011"); else if (a) q.set("tape", a); return `/assets/labels?${q}`; };
  const tab = (on: boolean): React.CSSProperties => on ? { background: "#C9D2F0", color: "#000C3B" } : { border: "1px solid #22307A", color: "var(--psg-muted)" };
  return (
    <>
      <style>{tape ? ptouchPrintCss(tape, labels.map(l => ptouchLength(tape, l.number, l.name, logoAspect(l.logo), !l.logo.includes("tws")))) : avery ? L6011_CSS : KIT_TAG_PRINT_CSS}</style>
      <header className="flex flex-col gap-2 pb-4 print:hidden">
        <div className="text-[13px]" style={{ color: "var(--psg-muted)" }}><Link href="/assets" style={{ color: "#C9D2F0" }}>Assets</Link> › Labels</div>
        <h1 className="text-2xl font-bold text-white m-0">Asset labels</h1>
        <span className="text-sm" style={{ color: "var(--psg-muted)" }}>{labels.length} label{labels.length === 1 ? "" : "s"} · {tape ? `Brother P-touch, ${tape}mm TZe tape, each label cut to the length of its name · in the Print window pick the P700 and its ${tape}mm paper size, at 100% with no margins` : avery ? "Avery L6011 silver labels, 27 to an A4 sheet · laser printer, print at 100% with no margins" : "kit tag, 50 × 25 mm, the same as Kit and stock · set the label printer to this size, no scaling"}. Scanning one opens the asset.</span>
        <div className="flex gap-2 flex-wrap items-center text-xs">
          <Link href={which(false)} className="px-2.5 py-1.5 rounded font-bold" style={tab(!avery && !tape)}>Label printer (50 × 25 mm)</Link>
          <Link href={which(true)} className="px-2.5 py-1.5 rounded font-bold" style={tab(avery)}>Avery L6011 (27 to a sheet)</Link>
          <Link href={which("24")} className="px-2.5 py-1.5 rounded font-bold" style={tab(tape === "24")}>P-touch 24mm tape</Link>
          <Link href={which("18")} className="px-2.5 py-1.5 rounded font-bold" style={tab(tape === "18")}>P-touch 18mm tape</Link>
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
            : tape ? labels.map(l => { const big = !l.logo.includes("tws"), len = ptouchLength(tape, l.number, l.name, logoAspect(l.logo), big); return <PtouchTag key={l.id} tape={tape} qr={l.qr} code={l.number} name={l.name} logo={l.logo} logoAlt={l.logoAlt} length={len} page={`pt${len}`} bigLogo={big} />; })
            : labels.map(l => <KitTag key={l.id} qr={l.qr} code={l.number} name={l.name} logo={l.logo} logoAlt={l.logoAlt} />)}
        </div>
      )}
    </>
  );
}
