// Group H&S stage 5: one photo on a logged check, for staff who can see the check.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile } from "@/lib/storage";
import { loadCheck } from "../../checks/load";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = Number((await ctx.params).id);
  const p = Number.isInteger(id) ? await prisma.hsCheckPhoto.findUnique({ where: { id }, include: { record: { select: { checkId: true } } } }) : null;
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = await loadCheck(String(p.record.checkId));
  if ("error" in r) return r.error;
  const buf = await loadFile(p.fileKey, p.data);
  if (!buf) return NextResponse.json({ error: "File missing" }, { status: 404 });
  return new NextResponse(buf, { headers: fileHeaders(p.mime, p.name, { "Cache-Control": "private, no-store" }) });
}
