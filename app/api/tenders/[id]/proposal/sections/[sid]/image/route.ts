// A section's picture (a room plan, a CAD drawing, a photo): PNG or JPEG, shown beside the text
// in the proposal. Anyone on the bid.
import { NextRequest, NextResponse } from "next/server";
import { bidFor } from "@/lib/bid";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { clearSectionImage, proposalData, sectionFor, setSectionImage } from "@/lib/proposal";

async function find(p: Promise<{ id: string; sid: string }>) {
  const { id, sid } = await p;
  const b = await bidFor(id);
  if ("error" in b) return b;
  const x = await sectionFor(b, sid);
  if ("error" in x) return { error: x.error! };
  return { b, s: x.s };
}

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string; sid: string }> }) {
  const x = await find(params);
  if ("error" in x) return x.error;
  const buf = x.s.imageMime ? await loadFile(x.s.imageKey, x.s.imageData) : null;
  if (!buf) return NextResponse.json({ error: "No picture" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: fileHeaders(x.s.imageMime, x.s.imageName, { "Cache-Control": "private, no-store" }) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; sid: string }> }) {
  const x = await find(params);
  if ("error" in x) return x.error;
  const fd = await req.formData().catch(() => null);
  const file = fd?.get("file");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "Choose a picture" }, { status: 400 });
  const r = await setSectionImage(x.s, file);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json(await proposalData(x.b));
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string; sid: string }> }) {
  const x = await find(params);
  if ("error" in x) return x.error;
  await clearSectionImage(x.s);
  return NextResponse.json(await proposalData(x.b));
}
