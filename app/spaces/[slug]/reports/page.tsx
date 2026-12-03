// Rentals & Crew reports: kit use, revenue, margin and crew (PSG Rentals & Crew, 3 Dec 2026)
import { rentalsData } from "../rentalsPage";
import Reports from "./Reports";

export default async function ReportsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const data = await rentalsData(slug);
  const tab = (["revenue", "margin", "kit", "crew"] as const).find(t => t === sp.tab) ?? "revenue";
  return <Reports space={data.space} tab={tab} />;
}
