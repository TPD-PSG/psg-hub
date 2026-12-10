// Group H&S stage 4: add a ticket for a member of staff who isn't in the crew directory (a Hub login or
// a TWS staff profile). Crew and freelancers' tickets go on their crew record, as before.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readDate, trainingEditor } from "../edit";

export async function POST(req: Request) {
  const me = await trainingEditor();
  if (me instanceof NextResponse) return me;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const type = await prisma.hsTicketType.findFirst({ where: { id: Number(b.typeId) || 0, archived: false }, select: { id: true } });
  if (!type) return NextResponse.json({ error: "Pick the ticket" }, { status: 400 });
  const userId = Number(b.userId) || null, staffProfileId = Number(b.staffProfileId) || null;
  if (!!userId === !!staffProfileId) return NextResponse.json({ error: "Pick who it's for" }, { status: 400 });
  if (userId) {
    if (!(await prisma.user.findFirst({ where: { id: userId, role: { in: ["admin", "member"] }, deactivatedAt: null } }))) return NextResponse.json({ error: "Pick a member of staff" }, { status: 400 });
    const crew = await prisma.crew.findUnique({ where: { userId }, select: { id: true, name: true } });
    if (crew) return NextResponse.json({ error: `${crew.name} is in the crew directory: add it to their crew record`, crewId: crew.id }, { status: 409 });
  }
  if (staffProfileId) {
    const s = await prisma.staffProfile.findUnique({ where: { id: staffProfileId }, select: { crewId: true, name: true } });
    if (!s) return NextResponse.json({ error: "Pick a member of staff" }, { status: 400 });
    if (s.crewId) return NextResponse.json({ error: `${s.name} is in the crew directory: add it to their crew record`, crewId: s.crewId }, { status: 409 });
  }
  const issuedAt = readDate(b.issuedAt), expiresAt = readDate(b.expiresAt);
  if (issuedAt === "bad" || expiresAt === "bad") return NextResponse.json({ error: "Dates are day, month and year" }, { status: 400 });
  const text = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
  const t = await prisma.hsTicket.create({ data: { typeId: type.id, userId, staffProfileId, title: text(b.title, 120), number: text(b.number, 60), issuedAt, expiresAt, addedById: me.userId } });
  return NextResponse.json({ id: t.id }, { status: 201 });
}
