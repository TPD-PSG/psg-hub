// Recruitment stage 4 (10 Dec 2026): when the chosen interviewers are busy, from the Hub calendar
// (leave, shows, meetings, other interviews). ?ids=1,2&from=ISO&to=ISO, up to 31 days.
import { NextResponse } from "next/server";
import { recMe } from "@/lib/recruitment";
import { interviewerBusy } from "@/lib/recruitmentRecord";

export async function GET(req: Request) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const p = new URL(req.url).searchParams;
  const ids = (p.get("ids") ?? "").split(",").map(Number).filter(n => Number.isInteger(n) && n > 0);
  const from = new Date(p.get("from") ?? ""), to = new Date(p.get("to") ?? "");
  if (!ids.length || isNaN(+from) || isNaN(+to) || to <= from || +to - +from > 31 * 86400e3) return NextResponse.json({ error: "Choose interviewers and up to a month" }, { status: 400 });
  return NextResponse.json({ busy: await interviewerBusy(me, ids, from, to) });
}
