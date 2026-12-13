// CDM appointment letters (13 Dec 2026): one letter for the signed-in staff member, if they may see its
// production's H&S.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/access";
import { hsStaff } from "../staff";

export async function loadLetter(idParam: string) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const l = await prisma.hsCdmLetter.findUnique({ where: { id: Number(idParam) || 0 }, select: { id: true, pack: { select: { productionId: true } } } });
  if (!l) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const access = await requireProductionAccess(l.pack.productionId, "hs");
  if ("error" in access) return access.error;
  return { me, id: l.id };
}
