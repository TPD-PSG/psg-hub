// Events stage 4.2: something shared with the client. GET opens its file (the team); DELETE takes it off.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { staffClientJson } from "@/lib/eventClient";
import { loadClientView } from "@/lib/eventClientStaff";

type P = { params: Promise<{ id: string; iid: string }> };

export async function GET(_req: NextRequest, { params }: P) {
  const { id, iid } = await params;
  const got = await loadClientView(id, false);
  if ("error" in got) return got.error;
  const it = await prisma.eventClientItem.findFirst({ where: { id: Number(iid) || 0, eventRecordId: got.event.id } });
  const buf = it?.fileName && it.fileMime ? await loadFile(it.fileKey, it.fileData).catch(() => null) : null;
  if (!it || !buf) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: fileHeaders(it.fileMime!, it.fileName!) });
}

export async function DELETE(_req: NextRequest, { params }: P) {
  const { id, iid } = await params;
  const got = await loadClientView(id, true);
  if ("error" in got) return got.error;
  const n = await prisma.eventClientItem.deleteMany({ where: { id: Number(iid) || 0, eventRecordId: got.event.id } });
  if (!n.count) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ...(await staffClientJson(got.event.id)), canEdit: true });
}
