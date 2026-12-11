// The Friday offers email in the Rentals space (rentals website stage 5, 11 Dec 2026)
import { rentalsData } from "../rentalsPage";
import FridayEmail from "./FridayEmail";

export default async function FridayEmailPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ email?: string }> }) {
  const data = await rentalsData((await params).slug);
  return <FridayEmail space={data.space} want={Number((await searchParams).email) || null} />;
}
