// Group H&S stage 7: load one method statement for the signed-in staff member, if they may see its show.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/access";
import { hsStaff } from "../staff";

export async function loadMs(idParam: string) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const ms = await prisma.hsMethodStatement.findUnique({ where: { id: Number(idParam) || 0 }, include: { pack: { select: { id: true, productionId: true, companyId: true, competentUserId: true, competentName: true, competentQual: true, production: { select: { name: true } } } } } });
  if (!ms) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const access = await requireProductionAccess(ms.pack.productionId, "hs");
  if ("error" in access) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return { me, ms };
}
