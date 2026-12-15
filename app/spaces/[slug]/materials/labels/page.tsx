// Printable QR labels for workshop stock (8 Dec 2026): all of it, ?section=<name>, or ?ids=1,2,3.
// 8 to an A4 sheet. The QR holds the item's code, which Scan out and Stock take read.
import Link from "next/link";
import { notFound } from "next/navigation";
import { serverApi } from "@/lib/serverApi";
import type { SpaceTheme } from "@/lib/spaces";
import PrintButton from "../../labels/PrintButton";
import { muted, pageHeader } from "@/lib/twsUi";
import { staffPageOrMyWork } from "@/lib/spaceStaffPage";
import { NO_SECTION, groupBySection } from "@/lib/stockSections";

type Item = { id: number; name: string; unit: string; code: string | null; section: string | null; location: string | null };

export default async function StockLabels({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ section?: string; ids?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) notFound();
  await staffPageOrMyWork(slug, { materials: true });
  const data = await serverApi<{ space?: SpaceTheme; items?: Item[] }>(`/api/spaces/${slug}/materials`);
  if (!data?.space || !data.items) notFound();
  const space = data.space, base = `/spaces/${slug}`;
  const labelLogo = space.kind === "workshop" || !space.kind ? space.logoUrl : "/psg-logo.png";
  const ids = sp.ids ? new Set(sp.ids.split(",").map(Number).filter(Boolean)) : null;
  const section = sp.section?.trim() || null;
  const items = groupBySection(data.items).filter(g => !section || g.section === section).flatMap(g => g.items)
    .filter(i => i.code && (!ids || ids.has(i.id)));
  const sections = groupBySection(data.items).map(g => g.section);
  return (
    <>
      <header style={pageHeader} className="px-4 sm:px-10 pt-5 pb-6 flex flex-col gap-2 print:hidden">
        <div className="text-[13px]" style={muted}><Link href={base} style={{ color: "var(--tws-accent-ink)" }}>{space.name}</Link> › <Link href={`${base}/materials`} style={{ color: "var(--tws-accent-ink)" }}>Materials &amp; kit</Link> › QR labels</div>
        <h1 style={{ margin: 0, fontSize: 30, lineHeight: "36px", fontWeight: 800 }}>QR labels{section ? `: ${section}` : ""}</h1>
        <span className="text-sm" style={muted}>{items.length} label{items.length === 1 ? "" : "s"} · 8 to an A4 sheet · stick them on the shelf or bin. Scanning one books it out to a build or counts it in a stock take.</span>
        <nav className="flex gap-2 flex-wrap text-xs" aria-label="Sections">
          {[null, ...sections].map(sec => (
            <Link key={sec ?? "all"} href={`${base}/materials/labels${sec ? `?section=${encodeURIComponent(sec)}` : ""}`} className="font-bold px-2.5 py-1.5"
              style={sec === section ? { background: "var(--tws-char)", color: "var(--tws-on-char, #fff)" } : { background: "var(--tws-ground)", color: "var(--tws-ink)", border: "1px solid var(--tws-line)" }}>{sec ?? "All"}</Link>
          ))}
        </nav>
        <div><PrintButton /></div>
      </header>
      <div className="px-4 sm:px-10 py-6 print:p-0">
        {items.length === 0 ? <p className="text-sm" style={muted}>No stock to label.</p> : (
          <div className="tws-labels grid grid-cols-1 sm:grid-cols-2 gap-3 print:gap-0">
            {items.map(i => (
              <div key={i.id} className="tws-label flex gap-3 p-3 bg-white" style={{ border: "1px solid #24272b", breakInside: "avoid" }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- QR from our own API */}
                <img src={`/api/stock/${i.id}/qr`} alt={`QR code for ${i.name}`} className="w-28 h-28 shrink-0" />
                <div className="min-w-0 flex flex-col gap-0.5" style={{ color: "#24272b", overflowWrap: "anywhere" }}>
                  <span className="text-[10px] font-bold tracking-[0.2em] uppercase">{space.shortName ?? space.name} · {i.section || NO_SECTION}</span>
                  <strong className="text-lg leading-tight break-words">{i.name}</strong>
                  <span className="text-sm font-bold" style={{ fontFamily: "ui-monospace, monospace" }}>#{i.code}</span>
                </div>
                {/* The company's logo: a workshop's own (TWS), or PSG's for PSG spaces */}
                {/* eslint-disable-next-line @next/next/no-img-element -- the company logo, served by the Hub */}
                {labelLogo && <img src={labelLogo} alt={space.name} className="ml-auto self-start w-16 h-auto max-h-16 object-contain shrink-0" />}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
