// Events stage 4.1: an invoice or receipt behind a client funds payment, for whoever sees Client funds.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFunds } from "@/lib/eventFunds";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; fid: string }> }) {
  const { id, fid } = await params;
  const got = await loadFunds(id, false);
  if ("error" in got) return got.error;
  const f = await prisma.eventFundFile.findFirst({ where: { id: Number(fid) || 0, payment: { eventRecordId: got.event.id } } });
  const buf = f ? await loadFile(f.fileKey, f.data).catch(() => null) : null;
  if (!f || !buf) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: fileHeaders(f.mime, f.name) });
}
