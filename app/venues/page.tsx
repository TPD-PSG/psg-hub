// Server side of the venues page: the list arrives with the page (same API and checks as the browser).
// Only the list: each venue's spec, notes and contacts load when it's opened (round 4 audit).
import { serverApi } from "@/lib/serverApi";
import VenuesView, { type Venue } from "./VenuesView";

export default async function VenuesPage() {
  const venues = await serverApi<Venue[]>("/api/venues?list=1");
  return <VenuesView initialVenues={Array.isArray(venues) ? venues : null} />;
}
