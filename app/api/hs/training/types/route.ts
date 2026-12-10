// Group H&S stage 4: add a ticket type (a column on the matrix).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { cleanTypeInput } from "@/lib/hsTrainingCore";
import { trainingEditor } from "../edit";

export async function POST(req: Request) {
  const me = await trainingEditor();
  if (me instanceof NextResponse) return me;
  const v = cleanTypeInput(await req.json().catch(() => ({})));
  if ("error" in v) return NextResponse.json(v, { status: 400 });
  if (await prisma.hsTicketType.findUnique({ where: { name: v.name } })) return NextResponse.json({ error: `There's already a ticket called ${v.name}` }, { status: 409 });
  const last = await prisma.hsTicketType.aggregate({ _max: { sortOrder: true } });
  const t = await prisma.hsTicketType.create({ data: { ...v, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
  return NextResponse.json({ id: t.id }, { status: 201 });
}
