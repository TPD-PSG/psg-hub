"use client";
// Marketing module frame (6 Dec 2026): heading, bot status line and the tab bar. Tabs arrive as each
// stage is built (Approvals, Assets & rights and the phase 2/3 screens come later).
import { useState } from "react";
import { useRouter } from "next/navigation";
import OverviewTab from "./OverviewTab";
import PostsTab from "./PostsTab";
import BrandsTab from "./BrandsTab";
import AssetsTab from "./AssetsTab";
import ApprovalsTab from "./ApprovalsTab";
import ReportsTab from "./ReportsTab";
import SeoTab from "./SeoTab";
import CampaignsTab from "./CampaignsTab";
import LeadsPanel from "./LeadsPanel";
import WebsiteTab from "./WebsiteTab";
import AdsTab from "./AdsTab";
import EmailTab from "./EmailTab";
import MailingListTab from "./MailingListTab";
import PrTab from "./PrTab";
import { eyebrow, muted, type MarketingTab, type Overview } from "./marketingTypes";

const TABS: { key: MarketingTab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "approvals", label: "Approvals" },
  { key: "posts", label: "Posts" },
  { key: "assets", label: "Assets & rights" },
  { key: "campaigns", label: "Campaigns & leads" },
  { key: "ads", label: "Ads" },
  { key: "email", label: "Email, Google & reviews" },
  { key: "list", label: "Mailing list" },
  { key: "pr", label: "Competitors, PR & bids" },
  { key: "seo", label: "SEO" },
  { key: "website", label: "Website briefs" },
  { key: "reports", label: "Reports" },
  { key: "brands", label: "Brands, budgets & approvers" },
];

export default function MarketingShell({ socialPilot = true, admin, initialTab, initialOverview, initialView, initialBatch }: { socialPilot?: boolean; admin: boolean; initialTab: MarketingTab; initialOverview: Overview | null; initialView: "calendar" | "list"; initialBatch: number | null }) {
  const router = useRouter();
  const [tab, setTab] = useState<MarketingTab>(initialTab);
  const go = (t: MarketingTab) => { setTab(t); router.replace(t === "overview" ? "/marketing" : `/marketing?tab=${t}`, { scroll: false }); };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className={eyebrow} style={muted}>Marketing</div>
          <h1 className="text-3xl font-bold text-white mt-1">Marketing</h1>
          <p className="text-sm mt-1 flex items-center gap-2" style={muted}>
            <span className="inline-block w-2 h-2 rounded-full" style={{ backgroundColor: "#10b981" }} aria-hidden />
            Marketing bot on: it drafts next week&apos;s batch overnight on Thursday; nothing posts until a batch is approved
          </p>
        </div>
        {socialPilot && (
          <a href="https://app.socialpilot.co" target="_blank" rel="noopener noreferrer" className="text-sm px-3 py-2 border hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>
            ↗ SocialPilot
          </a>
        )}
      </div>

      <div role="tablist" aria-label="Marketing" className="flex flex-wrap gap-x-6 gap-y-1 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
        {TABS.map(t => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => go(t.key)}
            className="pb-2.5 -mb-px text-sm whitespace-nowrap border-b-2 transition-colors"
            style={{ borderColor: tab === t.key ? "#fff" : "transparent", color: tab === t.key ? "#fff" : "var(--psg-muted)", fontWeight: tab === t.key ? 600 : 400 }}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "overview" && <OverviewTab admin={admin} initial={initialOverview} onOpen={go} />}
      {tab === "approvals" && <ApprovalsTab initialBatch={initialBatch} />}
      {tab === "posts" && <PostsTab admin={admin} initialView={initialView} />}
      {tab === "assets" && <AssetsTab />}
      {tab === "campaigns" && <div className="space-y-8"><CampaignsTab /><LeadsPanel /></div>}
      {tab === "ads" && <AdsTab />}
      {tab === "email" && <EmailTab />}
      {tab === "list" && <MailingListTab onOpenEmail={() => go("email")} />}
      {tab === "pr" && <PrTab />}
      {tab === "seo" && <SeoTab />}
      {tab === "website" && <WebsiteTab />}
      {tab === "reports" && <ReportsTab />}
      {tab === "brands" && <BrandsTab admin={admin} />}
    </div>
  );
}
