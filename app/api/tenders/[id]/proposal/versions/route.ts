// Every proposal PDF downloaded is kept as a version (brief: a record of what we sent). The page
// makes the PDF and sends it here. Anyone on the bid.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bidFor } from "@/lib/bid";
import { saveFile } from "@/lib/storage";
import { proposalData } from "@/lib/proposal";
import { VERSION_MAX } from "@/lib/proposalCore";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  const fd = await req.formData().catch(() => null);
  const file = fd?.get("file");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "No PDF" }, { status: 400 });
  if (file.type !== "application/pdf") return NextResponse.json({ error: "Only PDFs are kept" }, { status: 400 });
  if (file.size > VERSION_MAX) return NextResponse.json({ error: "That PDF is too big to keep (40 MB at most)" }, { status: 400 });
  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.subarray(0, 5).toString("latin1") !== "%PDF-") return NextResponse.json({ error: "That isn't a PDF" }, { status: 400 });
  const name = (file.name || "Proposal.pdf").slice(0, 200);
  const saved = await saveFile("proposal", name, buf, "application/pdf");
  await prisma.proposalVersion.create({ data: { tenderId: b.tender.id, name, size: buf.length, fileKey: saved.key, data: saved.key ? "" : (saved.base64 ?? ""), createdById: b.v.userId } });
  return NextResponse.json(await proposalData(b), { status: 201 });
}
