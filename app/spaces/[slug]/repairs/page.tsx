// Repairs and inspections on rental kit (PSG Rentals & Crew, 3 Dec 2026)
import { rentalsData } from "../rentalsPage";
import Repairs from "./Repairs";

export default async function RepairsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string; repair?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const data = await rentalsData(slug);
  return <Repairs initial={data} tab={sp.tab === "inspections" ? "inspections" : "repairs"} openId={sp.repair && /^\d+$/.test(sp.repair) ? Number(sp.repair) : null} />;
}
