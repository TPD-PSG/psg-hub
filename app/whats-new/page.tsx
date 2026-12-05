// What's new (Dec 2026): the release notes this person can see, newest first, by week.
import { serverApi } from "@/lib/serverApi";
import WhatsNewView, { type WhatsNewData } from "./WhatsNewView";

export const metadata = { title: "What's new · PSG Hub" };

export default async function WhatsNewPage() {
  const data = await serverApi<WhatsNewData>("/api/whats-new");
  return <WhatsNewView initial={data && Array.isArray(data.notes) ? data : null} />;
}
