// One newsletter contact (Marketing stage 3a). PATCH { name, organisation, brandIds } to change them,
// or { action: "unsubscribe" } when someone asks by phone or email. DELETE (admins): erase them on
// request; a fingerprint stays so they're never re-added by an import.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser, seesBrand } from "@/lib/marketing";
import { brandIdsOf } from "@/lib/marketingEmailCore";
import { erase } from "@/lib/marketingEmail";

export const dynamic = "force-dynamic";

async function load(params: Promise<{ id: string }>) {
  const m = await marketingUser();
  if ("error" in m) return { error: m.error };
  const id = Number((await params).id);
  const c = Number.isInteger(id) ? await prisma.marketingContact.findUnique({ where: { id } }) : null;
  if (!c || c.email.startsWith("erased:")) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  if (m.limit !== null) {
    let mine = false;
    for (const b of brandIdsOf(c.brandIds)) if (await seesBrand(m, b)) mine = true;
    if (!mine) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  }
  return { m, c };
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  const b = await req.json().catch(() => ({}));
  if (b.action === "unsubscribe") {
    await prisma.marketingContact.update({ where: { id: l.c.id }, data: { unsubscribedAt: l.c.unsubscribedAt ?? new Date(), consentNote: [l.c.consentNote, `Unsubscribed in the Hub by request`].filter(Boolean).join(" · ").slice(0, 300) } });
    return NextResponse.json({ ok: true });
  }
  const data: { name?: string | null; organisation?: string | null; brandIds?: string } = {};
  if ("name" in b) data.name = typeof b.name === "string" && b.name.trim() ? b.name.trim().slice(0, 120) : null;
  if ("organisation" in b) data.organisation = typeof b.organisation === "string" && b.organisation.trim() ? b.organisation.trim().slice(0, 160) : null;
  if (Array.isArray(b.brandIds)) {
    const ids = [...new Set(b.brandIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0))] as number[];
    for (const id of ids) if (!(await seesBrand(l.m, id))) return NextResponse.json({ error: "Choose your own brands" }, { status: 400 });
    data.brandIds = JSON.stringify(ids);
  }
  await prisma.marketingContact.update({ where: { id: l.c.id }, data });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  if (!l.m.admin) return NextResponse.json({ error: "Only admins can erase someone" }, { status: 403 });
  await erase(l.c.id);
  return NextResponse.json({ ok: true });
}
