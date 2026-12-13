// Finance › Projections (13 Dec 2026): add a Sage code from inside Projections. POST { code, name, entityId } puts
// it on that company's Sage list (Sage 50 export › Nominal codes; TWS has its own), so every page picks from the same codes.
// People who can edit projections may add a code; renaming and hiding stay on the nominal codes page.
// A code already on the list is given back as it is (a hidden one is shown again).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { goodNominalCode } from "@/lib/nominalCore";
import { bookOfEntity, nominalList } from "@/lib/nominalCodes";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as { code?: unknown; name?: unknown; entityId?: unknown };
  const book = await bookOfEntity(Number(b.entityId) || null);
  const code = String(b.code ?? "").trim();
  const name = String(b.name ?? "").trim().slice(0, 80);
  if (!goodNominalCode(code)) return NextResponse.json({ error: "A Sage code is 4 to 8 numbers, like 7400" }, { status: 400 });
  await nominalList(book); // fill the list first, so the first code added never lands on an empty list
  const had = await prisma.nominalCode.findUnique({ where: { book_code: { book, code } }, select: { code: true, name: true, active: true } });
  if (had) {
    if (!had.active) await prisma.nominalCode.update({ where: { book_code: { book, code } }, data: { active: true } });
    return NextResponse.json({ code: had.code, name: had.name, active: true, existed: true });
  }
  if (!name) return NextResponse.json({ error: `Give ${code} a name, as it is in Sage` }, { status: 400 });
  const n = await prisma.nominalCode.create({ data: { book, code, name, active: true }, select: { code: true, name: true, active: true } });
  return NextResponse.json({ ...n, existed: false });
}
