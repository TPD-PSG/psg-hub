// Group H&S stage 7 part 2: step 4, the pack's read list. POST { action }: "sync" brings in the crew booked
// on the show and the show's team; "add" adds someone by name (the company, anyone without a login);
// "paper" records that someone signed a paper copy; "remove" takes someone off the list.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { syncReaders } from "@/lib/hsPackParts";
import { loadPack } from "../../load";

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  const { pack } = r;
  const b = await req.json().catch(() => ({}));
  if (b.action === "sync") {
    const show = (await prisma.production.findUnique({ where: { id: pack.productionId }, select: { name: true } }))?.name ?? "";
    return NextResponse.json({ added: await syncReaders(pack, show) });
  }
  if (b.action === "add") {
    const name = text(b.name, 160);
    if (!name) return NextResponse.json({ error: "Give their name" }, { status: 400 });
    const x = await prisma.hsPackReader.create({ data: { packId: pack.id, name, role: text(b.role, 120) } });
    return NextResponse.json({ id: x.id }, { status: 201 });
  }
  const reader = await prisma.hsPackReader.findFirst({ where: { id: Number(b.readerId) || 0, packId: pack.id } });
  if (!reader) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (b.action === "paper") {
    if (!pack.counterAt) return NextResponse.json({ error: "People read and sign it once a director has countersigned it" }, { status: 409 });
    if (reader.signedAt) return NextResponse.json({ error: "They've already signed it" }, { status: 409 });
    await prisma.hsPackReader.update({ where: { id: reader.id }, data: { signedAt: new Date(), via: "paper" } });
    return NextResponse.json({ ok: true });
  }
  if (b.action === "remove") {
    await prisma.hsPackReader.delete({ where: { id: reader.id } });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
