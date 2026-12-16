// Apps development stage 12 (16 Dec 2026): Apps › Claude connector. The address to paste into Claude and who's
// connected. Apps tick to see; admins see everyone's connections.
import { appsSpacePage } from "@/lib/appsSpace";
import { connections, hubOrigin } from "@/lib/devMcp";
import { MCP_PATH } from "@/lib/devMcpCore";
import { ConnectorPage } from "@/components/apps/DevConnector";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";
export const metadata = { title: "Claude connector · PSG Apps" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { user } = await appsSpacePage(slug);
  const h = await headers();
  const origin = hubOrigin(new Request(`${h.get("x-forwarded-proto") ?? "http"}://${h.get("host") ?? "localhost"}/`));
  const isAdmin = user.role === "admin";
  return <div className="p-4 sm:p-6"><ConnectorPage address={`${origin}${MCP_PATH}`} initial={await connections({ id: user.id, isAdmin })} isAdmin={isAdmin} /></div>;
}
