// Add questions to a bid (anyone on it): one typed in, or the ones kept from the AI's reading.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bidData, bidFor, questionFields } from "@/lib/bid";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  const body = await req.json().catch(() => null);
  const list: Record<string, unknown>[] = Array.isArray(body?.questions) ? body.questions : body && typeof body === "object" ? [body] : [];
  if (!list.length) return NextResponse.json({ error: "Send the questions" }, { status: 400 });
  if (list.length > 120) return NextResponse.json({ error: "120 questions at a time at most" }, { status: 400 });
  const rows = [];
  for (const [i, q] of list.entries()) {
    const f = await questionFields(q ?? {}, true);
    if ("error" in f) return NextResponse.json({ error: list.length > 1 ? `Question ${i + 1}: ${f.error}` : f.error }, { status: 400 });
    rows.push(f.data);
  }
  const last = await prisma.bidQuestion.aggregate({ where: { tenderId: b.tender.id }, _max: { sortOrder: true } });
  let order = (last._max.sortOrder ?? 0) + 1;
  const count = await prisma.bidQuestion.count({ where: { tenderId: b.tender.id } });
  await prisma.bidQuestion.createMany({
    data: rows.map((d, i) => ({ ...d, wording: d.wording as string, number: (d.number as string) || String(count + i + 1), tenderId: b.tender.id, sortOrder: order++, ownerId: (d.ownerId as number | undefined) ?? null })),
  });
  return NextResponse.json(await bidData(b), { status: 201 });
}
