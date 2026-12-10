// Recruitment stage 2 (10 Dec 2026): an applicant's CV or photo of work, for Hub staff who can see
// the job's company. PDFs and pictures open in the page; Word files download.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { myCompanies, recMe } from "@/lib/recruitment";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const id = Number((await params).id);
  const f = Number.isInteger(id) ? await prisma.recApplicantFile.findUnique({ where: { id }, select: { name: true, mime: true, fileKey: true, fileData: true, applicant: { select: { job: { select: { companyId: true } } } } } }) : null;
  if (!f || !(await myCompanies(me)).some(c => c.id === f.applicant.job.companyId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = await loadFile(f.fileKey, f.fileData).catch(() => null);
  if (!buf) return NextResponse.json({ error: "The file can't be found" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: fileHeaders(f.mime, f.name) });
}
