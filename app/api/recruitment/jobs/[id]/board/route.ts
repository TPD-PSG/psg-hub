// Recruitment stage 3 (10 Dec 2026): a job's applicants board (GET), and which stages are switched
// off for the job (PUT { stagesOff: [...] }). New and Hired always stay on; a stage with anyone in it too.
import { NextResponse } from "next/server";
import { recMe } from "@/lib/recruitment";
import { getBoard, setStagesOff } from "@/lib/recruitmentBoard";

type Ctx = { params: Promise<{ id: string }> };
const deny = (s: 401 | 403) => NextResponse.json({ error: s === 401 ? "Unauthorized" : "Forbidden" }, { status: s });

export async function GET(_req: Request, { params }: Ctx) {
  const me = await recMe();
  if ("status" in me) return deny(me.status);
  const b = await getBoard(me, Number((await params).id));
  return b ? NextResponse.json(b) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function PUT(req: Request, { params }: Ctx) {
  const me = await recMe();
  if ("status" in me) return deny(me.status);
  const b = (await req.json().catch(() => ({}))) ?? {};
  const r = await setStagesOff(me, Number((await params).id), b.stagesOff);
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
