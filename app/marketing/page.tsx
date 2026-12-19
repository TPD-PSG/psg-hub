// Marketing (rebuilt 6 Dec 2026 as the Marketing module): Overview, Posts and Brands, budgets &
// approvers. The opening tab's data arrives with the page (same API and checks as the browser).
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { serverApi } from "@/lib/serverApi";
import { prisma } from "@/lib/prisma";
import { canAccess, parsePerms } from "@/lib/permissions";
import MarketingShell from "./MarketingShell";
import type { MarketingTab, Overview } from "./marketingTypes";

const TABS: MarketingTab[] = ["overview", "approvals", "posts", "assets", "campaigns", "ads", "email", "list", "pr", "seo", "website", "reports", "brands"];

export default async function MarketingPage({ searchParams }: { searchParams: Promise<{ tab?: string; view?: string; batch?: string }> }) {
  const u = (await auth())?.user as { role?: string; permissions?: string | null } | undefined;
  const role = u?.role ?? "member";
  // PSG staff with the Marketing section, and admins
  if (role !== "admin" && (role !== "member" || !canAccess(parsePerms(u?.permissions ?? null), "marketing", role))) redirect("/");
  const sp = await searchParams;
  // Old links: ?view=list opened the post list
  const tab: MarketingTab = TABS.includes(sp.tab as MarketingTab) ? (sp.tab as MarketingTab) : sp.view ? "posts" : "overview";
  const overview = tab === "overview" ? await serverApi<Overview>("/api/marketing/overview") : null;
  // Stage 3e: the SocialPilot link goes once it's been cancelled
  const socialPilot = !(await prisma.marketingSettings.findUnique({ where: { id: 1 }, select: { socialPilotCancelledAt: true } }))?.socialPilotCancelledAt;
  return <MarketingShell socialPilot={socialPilot} admin={role === "admin"} initialTab={tab} initialOverview={overview && "week" in overview ? overview : null} initialView={sp.view === "list" ? "list" : "calendar"} initialBatch={Number(sp.batch) > 0 ? Number(sp.batch) : null} />;
}
