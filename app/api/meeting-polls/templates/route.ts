// Meeting poll templates (stage 4). GET: the shared starters and my own. POST (staff): save one
// (admins can save a shared one, for everyone).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { askViewer } from "@/lib/askData";
import { templateData, templatesFor } from "@/lib/meetingPolls";

export const dynamic = "force-dynamic";
const isStaff = (role: string) => role === "admin" || role === "member";

export async function GET() {
  const v = await askViewer();
  if (!v) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isStaff(v.role)) return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  return NextResponse.json({ templates: await templatesFor(v), admin: v.role === "admin" });
}

export async function POST(req: Request) {
  const v = await askViewer();
  if (!v) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isStaff(v.role)) return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const data = templateData(b);
  if (!data.title) return NextResponse.json({ error: "Give the template a name" }, { status: 400 });
  if (b.shared === true && v.role !== "admin") return NextResponse.json({ error: "Only admins can make a template for everyone" }, { status: 403 });
  if ((await prisma.meetingPollTemplate.count({ where: { ownerId: v.userId } })) >= 50) return NextResponse.json({ error: "Up to 50 templates each" }, { status: 400 });
  const t = await prisma.meetingPollTemplate.create({ data: { ...data, ownerId: b.shared === true ? null : v.userId } });
  return NextResponse.json({ id: t.id }, { status: 201 });
}
