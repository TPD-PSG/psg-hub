// Group H&S stage 2 (10 Dec 2026): the Policy and arrangements page. Staff see it; admins and the
// group H&S leads change the organisation table, the site arrangements and the policies under it.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hsAccess, policyPage } from "@/lib/hsPolicy";
import { hsStaff } from "../staff";

export const dynamic = "force-dynamic";
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export async function GET() {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  return NextResponse.json(await policyPage(me.userId, me.role));
}

export async function PUT(req: Request) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  if (!(await hsAccess(me.userId, me.role)).groupLead) return NextResponse.json({ error: "Only admins and the H&S leads change this" }, { status: 403 });
  const b = await req.json().catch(() => ({}));

  if (Array.isArray(b.roles)) {
    const staff = new Set((await prisma.user.findMany({ where: { role: { in: ["admin", "member"] } }, select: { id: true } })).map(u => u.id));
    const companies = new Set((await prisma.hsCompany.findMany({ select: { id: true } })).map(c => c.id));
    const rows = [];
    for (const [i, r] of (b.roles as Record<string, unknown>[]).slice(0, 40).entries()) {
      const title = text(r?.title, 120);
      if (!title) return NextResponse.json({ error: "Every role needs a name" }, { status: 400 });
      const userId = r.userId == null || r.userId === "" ? null : Number(r.userId);
      if (userId !== null && !staff.has(userId)) return NextResponse.json({ error: "Pick someone with a staff login, or type a name" }, { status: 400 });
      const companyId = r.companyId == null || r.companyId === "" ? null : Number(r.companyId);
      if (companyId !== null && !companies.has(companyId)) return NextResponse.json({ error: "Unknown company" }, { status: 400 });
      rows.push({ title, userId, name: userId ? null : text(r.name, 120), position: text(r.position, 120), covers: text(r.covers, 160), companyId, sortOrder: i + 1 });
    }
    await prisma.$transaction([prisma.hsRole.deleteMany({}), prisma.hsRole.createMany({ data: rows })]);
  }

  if (Array.isArray(b.sites) && Array.isArray(b.arrangements)) {
    const existing = await prisma.hsSite.findMany({ where: { archived: false }, select: { id: true } });
    const keep: number[] = [];
    const siteIds = new Map<string, number>(); // the page's key (id, or "new-1") → the site's id
    for (const [i, s] of (b.sites as Record<string, unknown>[]).slice(0, 12).entries()) {
      const name = text(s?.name, 80);
      if (!name) return NextResponse.json({ error: "Every site needs a name" }, { status: 400 });
      const id = Number(s.id);
      if (existing.some(e => e.id === id)) { await prisma.hsSite.update({ where: { id }, data: { name, sortOrder: i + 1 } }); keep.push(id); siteIds.set(String(s.id), id); }
      else { const n = await prisma.hsSite.create({ data: { name, sortOrder: i + 1 } }); keep.push(n.id); siteIds.set(String(s.key ?? s.id), n.id); }
    }
    // Sites taken off are archived (stage 5's checks may hang off them), never deleted
    await prisma.hsSite.updateMany({ where: { archived: false, id: { notIn: keep } }, data: { archived: true } });
    const rows = [];
    for (const [i, a] of (b.arrangements as Record<string, unknown>[]).slice(0, 40).entries()) {
      const label = text(a?.label, 80);
      if (!label) return NextResponse.json({ error: "Every arrangement needs a name" }, { status: 400 });
      const values: Record<string, string> = {};
      for (const [k, v] of Object.entries((a.values ?? {}) as Record<string, unknown>)) {
        const id = siteIds.get(k), t = text(v, 300);
        if (id && t) values[String(id)] = t;
      }
      rows.push({ label, values: JSON.stringify(values), sortOrder: i + 1 });
    }
    await prisma.$transaction([prisma.hsArrangement.deleteMany({}), prisma.hsArrangement.createMany({ data: rows })]);
  }

  if (Array.isArray(b.subPolicies)) {
    const items = new Set((await prisma.complianceItem.findMany({ where: { archived: false }, select: { id: true } })).map(c => c.id));
    const existing = await prisma.hsSubPolicy.findMany({ where: { archived: false }, select: { id: true } });
    const keep: number[] = [];
    for (const [i, s] of (b.subPolicies as Record<string, unknown>[]).slice(0, 40).entries()) {
      const name = text(s?.name, 80);
      if (!name) return NextResponse.json({ error: "Every policy needs a name" }, { status: 400 });
      const complianceItemId = s.complianceItemId == null || s.complianceItemId === "" ? null : Number(s.complianceItemId);
      if (complianceItemId !== null && !items.has(complianceItemId)) return NextResponse.json({ error: "That compliance register entry has gone" }, { status: 400 });
      const id = Number(s.id), data = { name, complianceItemId, sortOrder: i + 1 };
      if (existing.some(e => e.id === id)) { await prisma.hsSubPolicy.update({ where: { id }, data }); keep.push(id); }
      else keep.push((await prisma.hsSubPolicy.create({ data })).id);
    }
    await prisma.hsSubPolicy.updateMany({ where: { archived: false, id: { notIn: keep } }, data: { archived: true } });
  }

  return NextResponse.json(await policyPage(me.userId, me.role));
}
