// Weekly offers in the Rentals space (rentals website stage 4, 11 Dec 2026)
import { rentalsData } from "../rentalsPage";
import Offers from "./Offers";
import Vans from "./Vans";

export default async function OffersPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ offer?: string }> }) {
  const data = await rentalsData((await params).slug);
  const want = Number((await searchParams).offer) || null;
  return <>
    <Offers space={data.space} products={data.products.map(p => ({ id: p.id, name: p.name, category: p.category, onWebsite: !!p.onWebsite, dayRate: p.dayRate, weekRate: p.weekRate ?? null }))} want={want} />
    {/* Stage 6: vans already going your way */}
    <Vans slug={data.space.slug} />
  </>;
}
