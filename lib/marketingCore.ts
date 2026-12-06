// Marketing lists shared by the server and the screens (no server imports here).

export const CHANNELS: { key: string; label: string; short: string; color: string }[] = [
  { key: "linkedin", label: "LinkedIn", short: "LinkedIn", color: "#0a66c2" },
  { key: "facebook", label: "Facebook", short: "FB", color: "#1877f2" },
  { key: "instagram", label: "Instagram", short: "Insta", color: "#e1306c" },
  { key: "google_business", label: "Google Business Profile", short: "Google", color: "#34a853" },
  { key: "blog", label: "Website blog", short: "Blog", color: "#a78bfa" },
  { key: "email", label: "Email newsletter", short: "Email", color: "#f59e0b" },
  { key: "google_ads", label: "Google Ads", short: "Ads", color: "#fbbc04" },
];
// Old posts may name these; they show but can't be picked for new posts
export const OLD_CHANNELS: Record<string, string> = { twitter: "Twitter / X", tiktok: "TikTok" };
export const channelLabel = (k: string | null | undefined) => (k ? CHANNELS.find(c => c.key === k)?.label ?? OLD_CHANNELS[k] ?? k : "No channel");
export const channelShort = (k: string | null | undefined) => (k ? CHANNELS.find(c => c.key === k)?.short ?? OLD_CHANNELS[k] ?? k : "—");
/** Channels a post can go out on (Google Ads are ads, not posts). */
export const POST_CHANNELS = CHANNELS.filter(c => c.key !== "google_ads");

export const POST_STATUSES: { key: string; label: string; color: string }[] = [
  { key: "draft", label: "Draft", color: "#9ca3af" },
  { key: "in_batch", label: "In a batch", color: "#a78bfa" },
  { key: "sent_back", label: "Sent back", color: "#f59e0b" },
  { key: "approved", label: "Approved", color: "#60a5fa" },
  { key: "scheduled", label: "Scheduled", color: "#3b82f6" },
  { key: "posting", label: "Posting", color: "#0ea5e9" },
  { key: "posted", label: "Posted", color: "#10b981" },
  { key: "failed", label: "Failed", color: "#ef4444" },
  { key: "cancelled", label: "Cancelled", color: "#6b7280" },
];
/** Statuses a person can set by hand. Approved/scheduled/posted only come from an approved batch. */
export const HAND_STATUSES = ["draft", "cancelled"];

export const CONNECTION: Record<string, { label: string; color: string }> = {
  not_connected: { label: "Not connected", color: "#9ca3af" },
  connected: { label: "Connected", color: "#10b981" },
  expired: { label: "Needs reconnecting", color: "#ef4444" },
};

/** Monday 00:00 (local) of the week a date falls in. */
export function weekStart(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
