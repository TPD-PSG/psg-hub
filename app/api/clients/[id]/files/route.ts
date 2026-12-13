// A client's files (13 Dec 2026): contracts, terms, PO paperwork, credit forms. PSG staff.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saveFile } from "@/lib/storage";
import { clientStaff } from "@/lib/clientAccess";
import { CLIENT_FILE_MAX, CLIENT_FILE_TYPES, clientFiles } from "@/lib/clientPage";
import { FILE_KINDS } from "@/lib/clientSummaryCore";

const idOf = async (p: Promise<{ id: string }>) => { const n = Number((await p).id); return Number.isInteger(n) && n > 0 ? n : 0; };

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await clientStaff();
  if ("error" in a) return a.error;
  return NextResponse.json(await clientFiles(await idOf(params)));
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await clientStaff();
  if ("error" in a) return a.error;
  const clientId = await idOf(params);
  if (!clientId || !(await prisma.client.count({ where: { id: clientId } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Choose a file to upload" }, { status: 400 });
  const kind = String(form.get("kind") ?? "other");
  if (!FILE_KINDS.some(k => k.key === kind)) return NextResponse.json({ error: "Choose what kind of file it is" }, { status: 400 });
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 12);
  if (!files.length) return NextResponse.json({ error: "Choose a file" }, { status: 400 });
  for (const f of files) {
    if (!CLIENT_FILE_TYPES.has(f.type)) return NextResponse.json({ error: `${f.name}: PDF, Word, Excel, pictures, text or emails only` }, { status: 400 });
    if (f.size > CLIENT_FILE_MAX) return NextResponse.json({ error: `${f.name} is over 25 MB` }, { status: 400 });
  }
  const caption = String(form.get("caption") ?? "").trim().slice(0, 200) || null;
  for (const f of files) {
    const stored = await saveFile("client-files", f.name, await f.arrayBuffer(), f.type);
    await prisma.clientFile.create({ data: { clientId, kind, name: f.name.slice(0, 200), mime: f.type, size: f.size, fileKey: stored.key, data: stored.base64, caption, uploadedById: a.userId } });
  }
  return NextResponse.json(await clientFiles(clientId), { status: 201 });
}
