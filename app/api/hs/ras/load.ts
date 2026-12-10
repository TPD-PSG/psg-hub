// Group H&S stage 3: load one risk assessment for the signed-in staff member, if they may see its company.
import { NextResponse } from "next/server";
import { hsCompanies, visibleCompanies } from "@/lib/hsOverview";
import { raDetail } from "@/lib/hsRa";
import { requireProductionAccess } from "@/lib/access";
import { hsLimit, hsStaff } from "../staff";

/** The assessment, if this person may see its company; or the error to send. */
export async function loadRa(idParam: string) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const id = Number(idParam) || 0;
  const d = await raDetail(id, me.userId, me.role);
  if (!d) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const visible = visibleCompanies(await hsCompanies(), await hsLimit(me));
  if (!visible.some(c => c.id === d.ra.companyId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Stage 7: a show's RA also needs the production's H&S
  if (d.ra.pack) { const a = await requireProductionAccess(d.ra.pack.productionId, "hs"); if ("error" in a) return NextResponse.json({ error: "Not found" }, { status: 404 }); }
  return { me, d };
}

