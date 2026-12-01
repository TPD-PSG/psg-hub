// A piece in Final Approval. POST (a form with a photo and an optional note) sends it to the
// designer, the first time or again after they said it requires attention. PUT { by } is the PM
// recording an approval the designer gave in person.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { workerFor } from "@/lib/pieceServer";
import { approvalsView, sendForApproval, approveInPerson } from "@/lib/approvalServer";

async function who(partId: string) {
  const p = /^\d+$/.test(partId) ? await prisma.buildPart.findUnique({ where: { id: Number(partId) }, select: { id: true, jobId: true } }) : null;
  if (!p) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const w = await workerFor(p.jobId);
  return "error" in w ? w : { w, partId: p.id };
}

export async function POST(req: Request, { params }: { params: Promise<{ partId: string }> }) {
  const o = await who((await params).partId);
  if ("error" in o) return o.error;
  const form = await req.formData().catch(() => null);
  const file = form?.get("photo");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "Add a photo of the finished piece" }, { status: 400 });
  const note = String(form?.get("note") ?? "").trim().slice(0, 2000) || null;
  const r = await sendForApproval(o.w, o.partId, file, note);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(await approvalsView(o.w), { status: 201 });
}

export async function PUT(req: Request, { params }: { params: Promise<{ partId: string }> }) {
  const o = await who((await params).partId);
  if ("error" in o) return o.error;
  const b = await req.json().catch(() => ({}));
  const by = typeof b.by === "string" && b.by.trim() ? b.by.trim() : null;
  const r = await approveInPerson(o.w, o.partId, by);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(await approvalsView(o.w));
}
