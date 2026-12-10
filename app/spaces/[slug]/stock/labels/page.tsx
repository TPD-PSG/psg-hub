// Printable QR labels for a rentals site's places (3 Dec 2026): ?site=<id>, or ?ids=1,2,3 for some
// places. 8 to an A4 sheet. The QR holds the place's code (LOC-0001), which the Hub's scanner reads.
import Link from "next/link";
import { notFound } from "next/navigation";
import { serverApi } from "@/lib/serverApi";
import type { SpaceTheme } from "@/lib/spaces";
import PrintButton from "../../labels/PrintButton";
import { muted, pageHeader } from "@/lib/twsUi";
import { staffPageOrMyWork } from "@/lib/spaceStaffPage";

type Site = { id: number; name: string; archived: boolean; locations: { id: number; name: string; code: string; archived: boolean }[] };

export default async function PlaceLabels({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ site?: string; ids?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) notFound();
  await staffPageOrMyWork(slug);
  const [data, home] = await Promise.all([
    serverApi<{ sites: Site[] }>(`/api/spaces/${slug}/rentals/locations`),
    serverApi<{ space?: SpaceTheme }>(`/api/spaces/${slug}/rentals`),
  ]);
  if (!data?.sites || !home?.space) notFound();
  const space = home.space;
  const ids = sp.ids ? new Set(sp.ids.split(",").map(Number).filter(Boolean)) : null;
  const siteId = sp.site && /^\d+$/.test(sp.site) ? Number(sp.site) : null;
  const labels = data.sites.filter(s => !siteId || s.id === siteId).flatMap(s => s.locations.filter(l => !l.archived && (!ids || ids.has(l.id))).map(l => ({ l, site: s.name })));
  const one = siteId ? data.sites.find(s => s.id === siteId)?.name : null;
  return (
    <>
      <header style={pageHeader} className="px-4 sm:px-10 pt-5 pb-6 flex flex-col gap-2 print:hidden">
        <div className="text-[13px]" style={muted}><Link href={`/spaces/${slug}`} style={{ color: "var(--tws-accent-ink)" }}>{space.name}</Link> › <Link href={`/spaces/${slug}/stock?tab=places`} style={{ color: "var(--tws-accent-ink)" }}>Stock</Link> › Labels</div>
        <h1 style={{ margin: 0, fontSize: 30, lineHeight: "36px", fontWeight: 800 }}>Place labels{one ? `: ${one}` : ""}</h1>
        <span className="text-sm" style={muted}>{labels.length} label{labels.length === 1 ? "" : "s"} · 8 to an A4 sheet · scanning one in Stock says which place you&apos;re at</span>
        <div><PrintButton /></div>
      </header>
      <div className="px-4 sm:px-10 py-6 print:p-0">
        {labels.length === 0 ? <p className="text-sm" style={muted}>No places to label.</p> : (
          <div className="tws-labels grid grid-cols-1 sm:grid-cols-2 gap-3 print:gap-0">
            {labels.map(({ l, site }) => (
              <div key={l.id} className="tws-label flex gap-3 p-3 bg-white" style={{ border: "1px solid #24272b", breakInside: "avoid" }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- QR from our own API */}
                <img src={`/api/rentals/locations/${l.id}/qr`} alt={`QR code for ${l.name}`} className="w-28 h-28 shrink-0" />
                <div className="min-w-0 flex flex-col gap-0.5" style={{ color: "#24272b", overflowWrap: "anywhere" }}>
                  <span className="text-[10px] font-bold tracking-[0.2em] uppercase">{space.shortName ?? space.name} · {site}</span>
                  <strong className="text-2xl leading-tight break-words">{l.name}</strong>
                  <span className="text-sm font-bold" style={{ fontFamily: "ui-monospace, monospace" }}>{l.code}</span>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element -- the PSG logo */}
                <img src="/psg-logo.png" alt="Production Solutions Group" className="ml-auto self-start w-16 h-auto shrink-0" />
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
