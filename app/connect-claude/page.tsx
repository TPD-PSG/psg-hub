// Apps development stage 12 (16 Dec 2026): the page Claude sends you to when you connect the PSG Hub connector.
// Signed-in only (the sign-in page brings you back here); checks the link, then asks you to Allow.
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canManageApps, canSeeApps } from "@/lib/permissions";
import { clientFor } from "@/lib/devMcp";
import { parseAuthorize } from "@/lib/devMcpCore";
import { AllowClaude } from "@/components/apps/DevConnector";

export const dynamic = "force-dynamic";
export const metadata = { title: "Connect Claude · PSG Hub" };

const Box = ({ children }: { children: React.ReactNode }) => <div className="p-6"><div className="max-w-lg mx-auto rounded-xl border p-6 text-sm text-white" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>{children}</div></div>;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const id = Number((await auth())?.user?.id);
  if (!Number.isInteger(id) || id <= 0) redirect(`/login?callbackUrl=${encodeURIComponent(`/connect-claude?${new URLSearchParams(q as Record<string, string>)}`)}`);
  const a = parseAuthorize(q);
  if ("error" in a) return <Box>{a.error}</Box>;
  const client = await clientFor(a.clientId, a.redirectUri);
  if (!client) return <Box>This connection link has run out or wasn&apos;t made by Claude. Start again from Claude&apos;s Connectors settings.</Box>;
  const u = await prisma.user.findUnique({ where: { id }, select: { name: true, role: true, permissions: true, deactivatedAt: true } });
  if (!u || u.deactivatedAt || !canSeeApps(u.role, u.permissions)) return <Box>Connecting Claude needs the Apps section in the Hub. Ask an admin to tick it for you in Admin › Users.</Box>;
  const params: Record<string, string> = { client_id: a.clientId, redirect_uri: a.redirectUri, code_challenge: a.codeChallenge, code_challenge_method: "S256", response_type: "code", ...(a.state ? { state: a.state } : {}), ...(a.resource ? { resource: a.resource } : {}) };
  return <div className="p-6"><AllowClaude params={params} clientName={client.name} userName={u.name} canManage={canManageApps(u.role, u.permissions)} /></div>;
}
