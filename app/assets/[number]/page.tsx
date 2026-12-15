// Assets (15 Dec 2026): one asset: what its QR label opens.
import { serverApi } from "@/lib/serverApi";
import AssetView, { type AssetData } from "./AssetView";

export const metadata = { title: "Asset · PSG Hub" };

export default async function AssetPage({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<{ added?: string }> }) {
  const n = decodeURIComponent((await params).number);
  const data = await serverApi<AssetData>(`/api/assets/${encodeURIComponent(n)}`);
  if (!data || !("asset" in data)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>No asset with the number {n}, or you&apos;re not signed in as PSG or TWS staff.</p>;
  return <AssetView initial={data} added={(await searchParams).added === "1"} />;
}
