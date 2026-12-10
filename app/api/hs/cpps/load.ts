// Group H&S stage 7: load one Construction Phase Plan for the signed-in staff member, if they may see its show.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/access";
import { hsStaff } from "../staff";

export async function loadCpp(idParam: string) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const cpp = await prisma.hsCpp.findUnique({ where: { id: Number(idParam) || 0 }, include: { pack: { select: { id: true, productionId: true, companyId: true, competentUserId: true, competentName: true, competentQual: true, production: { select: { name: true } } } } } });
  if (!cpp) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const access = await requireProductionAccess(cpp.pack.productionId, "hs");
  if ("error" in access) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return { me, cpp };
}
