// A production's PM contract (12 Dec 2026, Toby): Finance upload it on the PM fee and the Hub reads the fee,
// stages and retainer for them to check (lib/pmContractRead.ts); nothing is saved to the fee until they do.
// Kept with the fee, not in the production's documents (clients and freelancers can open those).
// POST (Finance): upload, keep and read it. GET: open it (PSG staff who can see the fee). DELETE (Finance).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/access";
import { requireFinanceEditor, requireFinanceStaff } from "@/lib/emailedInvoices";
import { inScope } from "@/lib/companyScope";
import { loadFile, removeFile, saveFile } from "@/lib/storage";
import { readPmContract } from "@/lib/pmContractRead";
import { readable } from "@/lib/venueDocReadCore";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
const MAX_BYTES = 20 * 1024 * 1024;

async function finance(productionId: number) {
  const who = await requireFinanceEditor();
  if ("error" in who) return { error: NextResponse.json({ error: "Only Finance upload PM contracts" }, { status: 403 }) };
  const p = await prisma.production.findUnique({ where: { id: productionId }, select: { entityId: true, pmContractKey: true } });
  if (!p || !inScope(who.limit, p.entityId)) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { p };
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const productionId = Number((await params).id);
  const f = await finance(productionId);
  if ("error" in f) return f.error;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "Choose the contract file" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "File too large (max 20 MB)" }, { status: 400 });
  const mime = file.type || "application/octet-stream";
  if (!readable(file.name, mime) || readable(file.name, mime) === "sheet") return NextResponse.json({ error: "Upload the contract as a PDF, Word file or photo" }, { status: 400 });
  const buf = Buffer.from(await file.arrayBuffer());
  const stored = await saveFile("pm-contracts", file.name, buf, mime);
  await prisma.production.update({ where: { id: productionId }, data: { pmContractName: file.name.slice(0, 200), pmContractMime: mime, pmContractKey: stored.key, pmContractData: stored.base64, pmContractAt: new Date() } });
  if (f.p.pmContractKey && f.p.pmContractKey !== stored.key) await removeFile(f.p.pmContractKey).catch(() => {});
  // A read that doesn't work isn't an error: the contract is kept and Finance type the stages in
  const read = form?.get("read") === "0" ? { error: null } : await readPmContract(file.name, mime, buf);
  return NextResponse.json({ contract: { name: file.name, at: new Date().toISOString() }, ...("proposal" in read ? read : { readError: read.error }) });
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const productionId = Number((await params).id);
  const fin = await requireFinanceStaff();
  const p = await prisma.production.findUnique({ where: { id: productionId }, select: { entityId: true, pmContractName: true, pmContractMime: true, pmContractKey: true, pmContractData: true } });
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if ("error" in fin || !inScope(fin.limit, p.entityId)) {
    const access = await requireProductionAccess(productionId, "budget");
    if ("error" in access) return access.error;
    if (access.role !== "admin" && access.role !== "member") return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  }
  const buf = p.pmContractName ? await loadFile(p.pmContractKey, p.pmContractData) : null;
  if (!buf) return NextResponse.json({ error: "No contract uploaded" }, { status: 404 });
  // Only PDFs and photos open in the browser; anything else downloads
  const inline = /^(application\/pdf|image\/(png|jpeg|gif|webp))$/.test(p.pmContractMime ?? "");
  return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": inline ? p.pmContractMime! : "application/octet-stream", "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${encodeURIComponent(p.pmContractName!)}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const productionId = Number((await params).id);
  const f = await finance(productionId);
  if ("error" in f) return f.error;
  await prisma.production.update({ where: { id: productionId }, data: { pmContractName: null, pmContractMime: null, pmContractKey: null, pmContractData: null, pmContractAt: null } });
  if (f.p.pmContractKey) await removeFile(f.p.pmContractKey).catch(() => {});
  return NextResponse.json({ ok: true });
}
