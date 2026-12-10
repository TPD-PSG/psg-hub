// Group H&S stage 5: the signed-in staff member and one site check they can see (or a ready-made
// error). Not in a route file: Next.js allows only handlers there.
import { NextResponse } from "next/server";
import { checkDetail } from "@/lib/hsChecks";
import { hsLimit, hsStaff } from "../staff";

export async function loadCheck(idParam: string) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return { error: me };
  const id = Number(idParam);
  const d = Number.isInteger(id) ? await checkDetail(id, me.userId, me.role, await hsLimit(me)) : null;
  if (!d) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { me, d };
}
