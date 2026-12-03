// Stock: places, moving kit and stock counts (PSG Rentals & Crew, 3 Dec 2026)
import { rentalsData } from "../rentalsPage";
import Stock from "./Stock";

export default async function StockPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string; count?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const data = await rentalsData(slug);
  const tab = sp.tab === "places" || sp.tab === "move" ? sp.tab : "counts";
  return <Stock initial={data} tab={tab} countId={sp.count && /^\d+$/.test(sp.count) ? Number(sp.count) : null} />;
}
