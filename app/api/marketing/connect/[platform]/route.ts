// Connect or disconnect a brand's LinkedIn / Facebook / Instagram (Marketing stage 1e, admins).
// GET ?brandId= sends the admin to the platform to sign in and allow posting; the platform sends
// them back to /api/marketing/connect/callback/…. DELETE ?brandId= forgets the connection.
// A division that posts on its parent's accounts is connected on the parent.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser } from "@/lib/marketing";
import { authorizeUrl, providerReady } from "@/lib/marketingPosting";
import { isDirect, signState } from "@/lib/marketingPostingCore";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ platform: string }> };
const back = (req: NextRequest, msg: string) => NextResponse.redirect(new URL(`/marketing?tab=brands&connect=${encodeURIComponent(msg)}`, req.nextUrl.origin));

async function check(req: NextRequest, ctx: Ctx) {
  const m = await marketingUser();
  if ("error" in m) return { error: m.error };
  if (!m.admin) return { error: NextResponse.json({ error: "Only admins connect accounts" }, { status: 403 }) };
  const platform = (await ctx.params).platform;
  if (!isDirect(platform)) return { error: NextResponse.json({ error: "Only LinkedIn, Facebook and Instagram connect here" }, { status: 400 }) };
  const brandId = Number(req.nextUrl.searchParams.get("brandId"));
  const brand = Number.isInteger(brandId) ? await prisma.marketingBrand.findUnique({ where: { id: brandId }, select: { id: true, accountsFromId: true, accountsFrom: { select: { name: true } }, channels: { where: { platform }, select: { id: true } } } }) : null;
  if (!brand) return { error: NextResponse.json({ error: "Brand not found" }, { status: 404 }) };
  if (brand.accountsFromId) return { error: NextResponse.json({ error: `This brand posts on ${brand.accountsFrom?.name ?? "another brand"}'s accounts: connect it there` }, { status: 400 }) };
  if (!brand.channels.length) return { error: NextResponse.json({ error: "Tick this channel for the brand first" }, { status: 400 }) };
  return { m, platform, brand };
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const c = await check(req, ctx);
  if ("error" in c) return c.error;
  if (!providerReady(c.platform)) return back(req, "Direct posting isn't set up on the server yet: the developer app details need adding in Railway (see the setup guide)");
  const state = signState({ brandId: c.brand.id, platform: c.platform, userId: c.m.userId, at: Date.now() });
  return NextResponse.redirect(authorizeUrl(c.platform, state));
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const c = await check(req, ctx);
  if ("error" in c) return c.error;
  await prisma.marketingChannel.update({ where: { id: c.brand.channels[0].id }, data: { status: "not_connected", tokenEnc: null, refreshEnc: null, tokenExpiresAt: null, refreshExpiresAt: null, connectedAt: null, connectedById: null, lastError: null } });
  return NextResponse.json({ ok: true });
}
