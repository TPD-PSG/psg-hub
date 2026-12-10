// Recruitment stage 3 (10 Dec 2026): everything that has happened to one applicant, newest first.
import { NextResponse } from "next/server";
import { recMe } from "@/lib/recruitment";
import { applicantLog } from "@/lib/recruitmentBoard";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const log = await applicantLog(me, Number((await params).id));
  return log ? NextResponse.json({ log }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
