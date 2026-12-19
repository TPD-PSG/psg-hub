// Shapes the Marketing screens use (6 Dec 2026).
export type Post = {
  id: number;
  title: string;
  caption: string | null;
  status: string;
  channel: string | null;
  scheduledAt: string | null;
  publishedAt: string | null;
  productionId: number | null;
  production: { id: number; name: string } | null;
  brandId: number | null;
  brand: { id: number; name: string; color: string | null } | null;
  imageUrl: string | null;
  link: string | null;
  tags: string | null;
  notes: string | null;
  createdByUserId: number | null;
  createdByUser: { id: number; name: string } | null;
  assets?: PostAsset[];
  batchId?: number | null;
  byBot?: boolean;
  sourceType?: string | null;
  sourceLabel?: string | null;
  sentBackNote?: string | null;
  lastError?: string | null;
  postedUrl?: string | null;
  campaign?: { id: number; name: string } | null;
};

export type Asset = {
  id: number; title: string; kind: string; brandId: number | null; productionId: number | null; rights: string; rightsNote: string | null;
  needsCredit: boolean; creditLine: string | null; tags: string | null; fileName: string; fileMime: string; fileSize: number; createdAt: string;
  brand: { id: number; name: string; color: string | null } | null;
  production: { id: number; name: string; marketingSignedOffAt: string | null } | null;
  uploadedBy: { id: number; name: string } | null;
};

export type PostAsset = { asset: { id: number; title: string; rights: string; fileMime: string; needsCredit: boolean; creditLine: string | null } };

export type Channel = { id: number; platform: string; accountName: string | null; status: string; tokenExpiresAt: string | null; accountId?: string | null; lastError?: string | null };

export type Brand = {
  id: number;
  name: string;
  color: string | null;
  voice: string | null;
  guidance: string | null;
  entityId: number | null;
  isApp?: boolean; // PSG mailing list: shows in the Apps section
  appKey?: string | null;
  entity: { id: number; name: string } | null;
  accountsFromId?: number | null;
  accountsFrom?: { id: number; name: string } | null;
  active: boolean;
  channels: Channel[];
  approvers: { id: number; name: string }[];
  cap: number | null;
};

export type Overview = {
  weekStart: string;
  week: Post[];
  counts: Record<string, number>;
  brands: { id: number; name: string; color: string | null; channels: { platform: string; status: string }[] }[];
  tiles?: { hasMetrics: boolean; reach: [number, number]; engagement: [number, number]; clicks: [number, number]; posted: [number, number]; leads?: [number, number]; adSpend?: [number, number] | null; adSales?: number | null; position?: { now: number | null; before: number | null } };
  problems?: { id: number; title: string; channel: string | null; status: string; lastError: string | null; scheduledAt: string | null; brand: { name: string; color: string | null } | null }[];
};

export type Settings = { creditDesigner: boolean; pauseMissedAds: boolean; stopAtCap: boolean; emailBatch: boolean };

export type MarketingTab = "overview" | "approvals" | "posts" | "assets" | "campaigns" | "ads" | "email" | "list" | "pr" | "seo" | "website" | "reports" | "brands";

export const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
export const muted = { color: "var(--psg-muted)" };
export const eyebrow = "text-[11px] font-semibold uppercase tracking-[0.2em]";
export const inp = "w-full rounded px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
export const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
