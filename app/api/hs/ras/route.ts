// Group H&S stage 3 (10 Dec 2026): the risk assessment register, and adding one (a draft to write now,
// or one marked To write). Refs run per company: TWS 37.01 after TWS 36.xx.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canEdit, hsAccess, raRegister } from "@/lib/hsRa";
import { nextRef } from "@/lib/hsRaCore";
import { hsLimit, hsStaff } from "../staff";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  return NextResponse.json(await raRegister(me.userId, me.role, await hsLimit(me)));
}

export async function POST(req: Request) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const b = await req.json().catch(() => ({}));
  const company = await prisma.hsCompany.findUnique({ where: { id: Number(b.companyId) || 0 }, select: { id: true, code: true, name: true } });
  if (!company) return NextResponse.json({ error: "Pick the company" }, { status: 400 });
  if (!canEdit(await hsAccess(me.userId, me.role), company.id)) return NextResponse.json({ error: `Only admins and the H&S leads add ${company.name}'s risk assessments` }, { status: 403 });
  const title = typeof b.title === "string" ? b.title.trim().slice(0, 160) : "";
  if (!title) return NextResponse.json({ error: "What's the activity?" }, { status: 400 });
  const refs = (await prisma.hsRiskAssessment.findMany({ where: { ref: { startsWith: `${company.code} ` } }, select: { ref: true } })).map(r => r.ref);
  const ra = await prisma.hsRiskAssessment.create({ data: { companyId: company.id, ref: nextRef(company.code, refs), title, status: b.toWrite === true ? "to_write" : "draft", createdById: me.userId } });
  return NextResponse.json({ id: ra.id, ref: ra.ref }, { status: 201 });
}
