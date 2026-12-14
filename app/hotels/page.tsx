// Server side: the list arrives with the page (same API and checks as the browser).
import { serverApi } from "@/lib/serverApi";
import HotelsView, { type Hotel } from "./HotelsView";

export default async function HotelsPage({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  const open = Number((await searchParams).open) || null; // ?open=<id> shows that hotel (the map, 14 Dec 2026)
  const data = await serverApi<Hotel[]>("/api/hotels");
  return <HotelsView initial={Array.isArray(data) ? data : null} openId={open} />;
}
