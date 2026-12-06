// The supplier's invoice itself (PDF or photo, from the email it came in, or uploaded by Finance when
// they typed it in), for whoever approves it.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { mayApprove } from "@/lib/purchaseApproval";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const u = session.user as { id?: string; role?: string; permissions?: string | null };
  const id = Number((await params).id);
  const inv = Number.isInteger(id) ? await prisma.companyInvoice.findUnique({
    where: { id },
    select: { type: true, approverId: true, approveProductionId: true, fileName: true, fileMime: true, fileKey: true, fileData: true, emailedInvoice: { select: { name: true, mime: true, file: true, fileKey: true } } },
  }) : null;
  if (!inv || inv.type !== "purchase" || (!inv.emailedInvoice && !inv.fileName)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await mayApprove({ id: Number(u.id), role: u.role ?? "", permissions: u.permissions ?? null }, inv))) return NextResponse.json({ error: "It's not yours to see" }, { status: 403 });
  const f = inv.emailedInvoice ?? { name: inv.fileName!, mime: inv.fileMime ?? "application/pdf", file: inv.fileData ?? "", fileKey: inv.fileKey };
  const buf = await loadFile(f.fileKey, f.file);
  if (!buf) return NextResponse.json({ error: "The file is missing" }, { status: 404 });
  return new NextResponse(buf, { headers: fileHeaders(f.mime, f.name) });
}
