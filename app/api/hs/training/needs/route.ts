// Group H&S stage 4: what needs a ticket. A skill (crew booked on a role naming that skill must hold it,
// in date, for the days booked) or everyone working for a company (shown as Need on the matrix).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { trainingEditor } from "../edit";

export async function POST(req: Request) {
  const me = await trainingEditor();
  if (me instanceof NextResponse) return me;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const type = await prisma.hsTicketType.findFirst({ where: { id: Number(b.typeId) || 0, archived: false }, select: { id: true } });
  if (!type) return NextResponse.json({ error: "Pick the ticket" }, { status: 400 });
  const skillId = Number(b.skillId) || null, companyId = Number(b.companyId) || null;
  if (!!skillId === !!companyId) return NextResponse.json({ error: "Pick a skill or a company" }, { status: 400 });
  if (skillId && !(await prisma.skill.findFirst({ where: { id: skillId, archived: false } }))) return NextResponse.json({ error: "That skill isn't on the list" }, { status: 400 });
  if (companyId && !(await prisma.hsCompany.findUnique({ where: { id: companyId } }))) return NextResponse.json({ error: "Pick the company" }, { status: 400 });
  if (await prisma.hsTicketNeed.findFirst({ where: { typeId: type.id, skillId, companyId } })) return NextResponse.json({ error: "That's already set" }, { status: 409 });
  const n = await prisma.hsTicketNeed.create({ data: { typeId: type.id, skillId, companyId } });
  return NextResponse.json({ id: n.id }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const me = await trainingEditor();
  if (me instanceof NextResponse) return me;
  const id = Number(req.nextUrl.searchParams.get("id"));
  const n = Number.isInteger(id) ? await prisma.hsTicketNeed.findUnique({ where: { id } }) : null;
  if (!n) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.hsTicketNeed.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
