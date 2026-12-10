// Group H&S stage 7: load one show pack for the signed-in staff member, if they may see its production.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/access";
import { hsStaff } from "../staff";

/** The pack, if this person may see its production's H&S; or the error to send. */
export async function loadPack(idParam: string) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const pack = await prisma.hsShowPack.findUnique({ where: { id: Number(idParam) || 0 } });
  if (!pack) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const access = await requireProductionAccess(pack.productionId, "hs");
  if ("error" in access) return access.error;
  return { me, pack };
}
