// Phone apps stage 5 (9 Dec 2026): my tasks in the app. GET mine to do and those waiting for my sign-off;
// POST { taskId, do: "done" | "undo" | "signoff" } changes only its status (a task needing sign-off goes
// to its sign-off person, who's told), so nothing else on the task is touched.
import { NextRequest, NextResponse } from "next/server";
import { myTasks, staffViewer, taskDo } from "@/lib/staffApp";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await staffViewer();
  if (!v) return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  if (!v.tasks) return NextResponse.json({ error: "Your login doesn't have Tasks" }, { status: 403 });
  return NextResponse.json(await myTasks(v));
}

export async function POST(req: NextRequest) {
  const v = await staffViewer();
  if (!v) return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  if (!v.tasks) return NextResponse.json({ error: "Your login doesn't have Tasks" }, { status: 403 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const id = Number(b.taskId);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Pick a task" }, { status: 400 });
  const r = await taskDo(v, id, b.do);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status ?? 400 });
  return NextResponse.json(r);
}
