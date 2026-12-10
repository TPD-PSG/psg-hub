// Group H&S stage 6: the risk assessments an incident or a toolbox talk can be linked to (any staff).
import { NextResponse } from "next/server";
import { raOptions } from "@/lib/hsIncidents";
import { hsLimit, hsStaff } from "../../staff";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  return NextResponse.json({ ras: await raOptions(await hsLimit(me)) });
}
