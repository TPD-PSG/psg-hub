// Group H&S stage 6 (board 7): "My H&S" on a phone: report something, read and sign, my tickets, on site today.
import { NextResponse } from "next/server";
import { myHs } from "@/lib/hsIncidents";
import { hsLimit, hsStaff } from "../staff";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  return NextResponse.json(await myHs(me.userId, me.role, await hsLimit(me)));
}
