// Assets stage 6 (15 Dec 2026): change a tool (any staff; cost only Finance and directors), or delete
// one added by mistake (admins).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assetViewer } from "@/lib/assetsServer";
import { changeSoftware, softwareList } from "@/lib/software";
import { softwareError } from "@/lib/softwareRoute";

export const dynamic = "force-dynamic";
const idOf = (s: string) => (/^\d+$/.test(s) ? Number(s) : null);

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const id = idOf((await params).id);
  try {
    const done = id ? await changeSoftware(id, (await req.json().catch(() => ({}))) as Record<string, unknown>, v) : null;
    if (!done) return NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch (e) { return softwareError(e); }
  return NextResponse.json(await softwareList(v));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  if (v.role !== "admin") return NextResponse.json({ error: "Only an admin can delete a tool: mark it Cancelled instead" }, { status: 403 });
  const id = idOf((await params).id);
  const gone = id ? await prisma.software.delete({ where: { id } }).catch(() => null) : null;
  if (!gone) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(await softwareList(v));
}
