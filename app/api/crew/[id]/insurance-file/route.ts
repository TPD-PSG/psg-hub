// 8 Dec 2026: open the copy of someone's insurance certificate (anyone who can see the crew directory,
// like the copies of their tickets).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { crewUser } from "@/lib/crewPeople";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await crewUser();
  if ("error" in me) return me.error;
  const id = Number((await params).id);
  const c = Number.isInteger(id) ? await prisma.crew.findUnique({ where: { id }, select: { insuranceFileName: true, insuranceMime: true, insuranceFileKey: true, insuranceData: true } }) : null;
  if (!c?.insuranceFileName) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = await loadFile(c.insuranceFileKey, c.insuranceData);
  if (!buf) return NextResponse.json({ error: "File missing" }, { status: 404 });
  return new NextResponse(buf, { headers: fileHeaders(c.insuranceMime ?? "application/octet-stream", c.insuranceFileName, { "Cache-Control": "private, no-store" }) });
}
