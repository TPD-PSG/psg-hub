// Admin › What's new: the release notes behind the What's new page and the Monday email.
import { serverApi } from "@/lib/serverApi";
import WhatsNewAdmin, { type AdminData } from "./WhatsNewAdmin";

export const metadata = { title: "What's new · Admin · PSG Hub" };

export default async function AdminWhatsNewPage() {
  const data = await serverApi<AdminData>("/api/admin/whats-new");
  if (!data || !Array.isArray(data.notes)) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Only admins look after What&apos;s new.</p>;
  return <WhatsNewAdmin initial={data} />;
}
