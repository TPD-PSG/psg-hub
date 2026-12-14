// Server side: the list arrives with the page (same API and checks as the browser).
import { serverApi } from "@/lib/serverApi";
import SuppliersView, { type Supplier } from "./SuppliersView";

export default async function SuppliersPage({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  const open = Number((await searchParams).open) || null; // ?open=<id> shows that supplier (duplicate check, 14 Dec 2026)
  const data = await serverApi<Supplier[]>("/api/suppliers");
  return <SuppliersView initial={Array.isArray(data) ? data : null} openId={open} />;
}
