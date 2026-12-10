// Group H&S stage 4 (10 Dec 2026): the training and tickets matrix (board 5). All staff can see it.
import { NextResponse } from "next/server";
import { trainingMatrix } from "@/lib/hsTraining";
import { hsLimit, hsStaff } from "../staff";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  return NextResponse.json(await trainingMatrix(me.userId, me.role, await hsLimit(me)));
}
