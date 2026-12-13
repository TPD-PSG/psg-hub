// PSG Apps space: New account (13 Dec 2026). Admins and PSG staff with the Apps tick; checked fresh (lib/appsSpace.ts).
import { appsSpacePage } from "@/lib/appsSpace";
import { notFound } from "next/navigation";
import { AppsNewAccount } from "@/components/apps/AppsViews";

export const dynamic = "force-dynamic";
export const metadata = { title: "New account · PSG Apps" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { user } = await appsSpacePage(slug);
  if (!user.canManage) notFound();
  return <div className="p-4 sm:p-6"><AppsNewAccount /></div>;
}
