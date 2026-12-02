// My notifications (1 Dec 2026): everything you've been sent, and your own settings for how you're told.
import { serverApi } from "@/lib/serverApi";
import NotificationsView, { type Page, type Settings } from "./NotificationsView";

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const [page, settings] = await Promise.all([
    serverApi<Page>("/api/notifications?page=1"),
    serverApi<Settings>("/api/notifications/settings"),
  ]);
  return (
    <NotificationsView
      tab={tab === "settings" ? "settings" : "all"}
      initialPage={page && typeof page === "object" && "items" in page ? page : null}
      initialSettings={settings && typeof settings === "object" && "kinds" in settings ? settings : null}
    />
  );
}
