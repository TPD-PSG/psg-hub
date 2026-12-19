// One kept copy (19 Dec 2026): the email as it went (JSON), or ?file=<attachment id> for a file exactly as attached.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { loadFile } from "@/lib/storage";
import { KIND_LABELS, kindsFor } from "@/lib/sentDocuments";

type Ctx = { params: Promise<{ id: string }> };
const safe = (s: string) => s.replace(/[^\w .()-]/g, "").slice(0, 150) || "file";
const INLINE = new Set(["application/pdf", "image/png", "image/jpeg", "text/plain"]);

export async function GET(req: NextRequest, { params }: Ctx) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  const allowed = kindsFor(who.admin);
  const d = Number.isInteger(id) ? await prisma.sentDocument.findUnique({ where: { id }, include: { attachments: { select: { id: true, name: true, mime: true, size: true } } } }) : null;
  if (!d || (allowed && !allowed.includes(d.kind))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const fileId = Number(req.nextUrl.searchParams.get("file"));
  if (fileId) {
    const a = await prisma.sentAttachment.findFirst({ where: { id: fileId, docId: d.id } });
    const buf = a ? await loadFile(a.fileKey, a.fileData).catch(() => null) : null;
    if (!a || !buf) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const inline = INLINE.has(a.mime);
    return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": inline ? a.mime : "application/octet-stream", "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${safe(a.name)}"`, "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" } });
  }
  const by = d.byId ? await prisma.user.findUnique({ where: { id: d.byId }, select: { name: true } }) : null;
  return NextResponse.json({ id: d.id, rebuilt: d.rebuilt, kind: d.kind, kindLabel: KIND_LABELS[d.kind] ?? d.kind, subject: d.subject, html: d.html, sentTo: d.sentTo, cc: d.cc, fromAddr: d.fromAddr, by: by?.name ?? null, sentAt: d.sentAt, attachments: d.attachments });
}
