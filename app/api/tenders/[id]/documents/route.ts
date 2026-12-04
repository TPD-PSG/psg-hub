// Upload the buyer's documents to a bid (anyone on it). Several files at once; each gets a kind
// guessed from its name unless one is given.
import { NextRequest, NextResponse } from "next/server";
import { addBuyerDocument, bidData, bidFor } from "@/lib/bid";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  const fd = await req.formData().catch(() => null);
  const files = (fd?.getAll("file") ?? []).filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return NextResponse.json({ error: "Choose a file" }, { status: 400 });
  if (files.length > 20) return NextResponse.json({ error: "20 files at a time at most" }, { status: 400 });
  const errors: string[] = [];
  for (const f of files) {
    const r = await addBuyerDocument(b.tender.id, f, fd!.get("kind"), fd!.get("version"), b.v.userId);
    if ("error" in r) errors.push(`${f.name}: ${r.error}`);
  }
  if (errors.length === files.length) return NextResponse.json({ error: errors.join("\n") }, { status: 400 });
  return NextResponse.json({ ...(await bidData(b)), errors }, { status: 201 });
}
