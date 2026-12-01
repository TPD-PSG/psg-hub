// Send (or send again) a staff profile's basic login invite. The link comes back to copy.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForWorkshop, inviteProfile } from "@/lib/staffServer";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const p = /^\d+$/.test(id) ? await prisma.staffProfile.findUnique({ where: { id: Number(id) }, select: { id: true, name: true, email: true, entityId: true, archived: true } }) : null;
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const who = await staffForWorkshop(p.entityId);
  if ("error" in who) return who.error;
  if (p.archived) return NextResponse.json({ error: "They're not in use: use them again first" }, { status: 409 });
  const r = await inviteProfile(p);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json(r);
}
