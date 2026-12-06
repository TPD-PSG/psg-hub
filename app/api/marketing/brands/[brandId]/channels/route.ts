// Set a channel's account (Marketing stage 1e, admins): PUT { platform, accountId } — the LinkedIn
// company page ID or Facebook Page ID to post to, needed when the person connecting manages several.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ADMIN_ONLY, marketingUser } from "@/lib/marketing";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ brandId: string }> }) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return ADMIN_ONLY();
  const brandId = Number((await params).brandId);
  const b = await req.json().catch(() => ({})) as { platform?: unknown; accountId?: unknown };
  const accountId = typeof b.accountId === "string" ? b.accountId.trim() : "";
  if (accountId && !/^[0-9A-Za-z:_.-]{1,80}$/.test(accountId)) return NextResponse.json({ error: "That doesn't look like an account ID (numbers, from the page's address)" }, { status: 400 });
  const ch = Number.isInteger(brandId) && typeof b.platform === "string" ? await prisma.marketingChannel.findUnique({ where: { brandId_platform: { brandId, platform: b.platform } } }) : null;
  if (!ch) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.marketingChannel.update({ where: { id: ch.id }, data: { accountId: accountId || null } });
  return NextResponse.json({ ok: true });
}
