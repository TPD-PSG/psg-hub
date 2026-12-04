// A company's profile for bids (name, numbers, addresses, turnover): directors and BD save it.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { library, libraryViewer, profileFields } from "@/lib/tenderLibrary";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ entityId: string }> }) {
  const v = await libraryViewer();
  if ("error" in v) return v.error;
  const entityId = Number((await params).entityId);
  if (!Number.isInteger(entityId) || !(await prisma.entity.count({ where: { id: entityId } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ error: "Send the profile" }, { status: 400 });
  const f = profileFields(b);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  await prisma.companyProfile.upsert({ where: { entityId }, create: { entityId, ...f.data }, update: f.data });
  return NextResponse.json(await library());
}
