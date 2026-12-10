// Group H&S stage 7 (11 Dec 2026): Health & Safety › Show RAMS and CPPs (every show pack and the library
// of show RAs), and starting a show's pack.
import { NextResponse } from "next/server";
import { requireProductionAccess } from "@/lib/access";
import { createPack, showRamsPage } from "@/lib/hsShow";
import { hsLimit, hsStaff } from "../staff";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  return NextResponse.json(await showRamsPage(me.userId, me.role, await hsLimit(me)));
}

export async function POST(req: Request) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const b = await req.json().catch(() => ({}));
  const productionId = Number(b.productionId) || 0;
  const access = await requireProductionAccess(productionId, "hs");
  if ("error" in access) return access.error;
  const r = await createPack(productionId, me.userId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ id: r.id, productionId }, { status: 201 });
}
