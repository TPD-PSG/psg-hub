// Events stage 4.2: stop letting someone into the client view by email (their login stays; it no longer shows this event).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffClientJson } from "@/lib/eventClient";
import { loadClientView } from "@/lib/eventClientStaff";

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string; aid: string }> }) {
  const { id, aid } = await params;
  const got = await loadClientView(id, true);
  if ("error" in got) return got.error;
  const n = await prisma.eventClientAccess.deleteMany({ where: { id: Number(aid) || 0, eventRecordId: got.event.id } });
  if (!n.count) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ...(await staffClientJson(got.event.id)), canEdit: true });
}
