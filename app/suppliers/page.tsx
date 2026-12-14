// Server side: the list arrives with the page (same API and checks as the browser).
import { serverApi } from "@/lib/serverApi";
import SuppliersView, { type Supplier } from "./SuppliersView";

export default async function SuppliersPage({ searchParams }: { searchParams: Promise<{ open?: string; insurance?: string }> }) {
  const sp = await searchParams;
  // ?open=<id> shows that supplier (duplicate check, 14 Dec 2026); ?insurance=<id> too (the insurance reminder)
  const open = Number(sp.open) || Number(sp.insurance) || null;
  const data = await serverApi<Supplier[]>("/api/suppliers");
  return <SuppliersView initial={Array.isArray(data) ? data : null} openId={open} />;
}
