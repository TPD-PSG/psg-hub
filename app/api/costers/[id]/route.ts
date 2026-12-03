// One staffing coster. GET: the grid, totals, crew (with public liability) and sign-off state.
// PUT { name?, content? } saves it: a change after it was sent or signed off makes it a draft again
// (the producer's link stops working; its budget lines stay until it's signed off again).
// DELETE removes it (budget lines made from it stay on the Budget).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { costerFor, costerOut, reopenIfChanged } from "@/lib/staffingCosterServer";
import { cleanContent } from "@/lib/staffingCoster";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await costerFor((await params).id);
  if ("error" in r) return r.error;
  return NextResponse.json(await costerOut(r.coster, r.user));
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await costerFor((await params).id);
  if ("error" in r) return r.error;
  const b = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  let name = r.coster.name;
  if ("name" in b) {
    const n = typeof b.name === "string" && b.name.trim() ? b.name.trim().slice(0, 80) : null;
    if (!n) return NextResponse.json({ error: "Give the coster a name" }, { status: 400 });
    data.name = name = n;
  }
  if ("content" in b) {
    const f = cleanContent(b.content && typeof b.content === "object" ? b.content : {});
    if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
    const crewIds = [...new Set(f.data.rows.map(x => x.crewId).filter((x): x is number => !!x))];
    if (crewIds.length && (await prisma.crew.count({ where: { id: { in: crewIds } } })) !== crewIds.length) return NextResponse.json({ error: "Pick people from the crew list" }, { status: 400 });
    Object.assign(data, { content: JSON.stringify(f.data) }, await reopenIfChanged(r.coster, f.data, name !== r.coster.name));
  } else if (name !== r.coster.name && r.coster.status !== "draft") Object.assign(data, { status: "draft", token: null });
  const c = await prisma.staffingCoster.update({ where: { id: r.coster.id }, data });
  return NextResponse.json(await costerOut(c, r.user));
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await costerFor((await params).id);
  if ("error" in r) return r.error;
  await prisma.staffingCoster.delete({ where: { id: r.coster.id } });
  return NextResponse.json({ deleted: true });
}
