// One lead (stage 2e). PATCH { action: "bd" }: add it to BD as a deal at Lead stage (staff who can add
// deals). { action: "dismiss" }: not a lead (spam, a job hunter, a supplier). { action: "reopen" }:
// back to new, if it isn't in BD yet.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { marketingUser, seesBrand } from "@/lib/marketing";
import { addLeadToBd, LEAD_SELECT } from "@/lib/marketingLeads";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const id = Number((await params).id);
  const lead = Number.isInteger(id) ? await prisma.marketingLead.findUnique({ where: { id }, select: { id: true, brandId: true, status: true } }) : null;
  if (!lead || (m.limit !== null && !(await seesBrand(m, lead.brandId)))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { action } = await req.json().catch(() => ({}));
  if (action === "bd") {
    const role = ((await auth())?.user as { role?: string } | undefined)?.role;
    if (role !== "admin" && role !== "member") return NextResponse.json({ error: "Only staff who can add BD deals can do that" }, { status: 403 });
    const r = await addLeadToBd(id, m.userId);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  } else if (action === "dismiss" || action === "reopen") {
    if (lead.status === "added") return NextResponse.json({ error: "It's already in BD: change it there" }, { status: 409 });
    await prisma.marketingLead.update({ where: { id }, data: action === "dismiss" ? { status: "dismissed", decidedById: m.userId, decidedAt: new Date() } : { status: "new", decidedById: null, decidedAt: null } });
  } else {
    return NextResponse.json({ error: "Add to BD, not a lead, or reopen?" }, { status: 400 });
  }
  return NextResponse.json(await prisma.marketingLead.findUnique({ where: { id }, select: LEAD_SELECT }));
}
