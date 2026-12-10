// Recruitment stage 4 (10 Dec 2026): things done on an applicant's record. JSON { action: comment |
// delete_comment | task | task_update | team | score | interview | cancel_interview | delete_file, … };
// a form (multipart: kind, file) adds a document.
import { NextResponse } from "next/server";
import { recMe } from "@/lib/recruitment";
import { addComment, addDocument, addTask, cancelInterview, createInterview, deleteComment, deleteDocument, messageTeam, saveScorecard, updateTask } from "@/lib/recruitmentRecord";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const id = Number((await params).id);
  let r;
  if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    const f = form?.get("file");
    if (!form || !f || typeof f === "string" || !f.size) return NextResponse.json({ error: "Choose a file" }, { status: 400 });
    r = await addDocument(me, id, String(form.get("kind") ?? "other"), { name: f.name || "file", type: f.type || "application/octet-stream", size: f.size, buffer: Buffer.from(await f.arrayBuffer()) });
  } else {
    const b = (await req.json().catch(() => ({}))) ?? {};
    const n = (k: string) => Number(b[k]);
    switch (b.action) {
      case "comment": r = await addComment(me, id, b.text); break;
      case "delete_comment": r = await deleteComment(me, id, n("commentId")); break;
      case "task": r = await addTask(me, id, b); break;
      case "task_update": r = await updateTask(me, id, n("taskId"), b); break;
      case "team": r = await messageTeam(me, id, b.text); break;
      case "score": r = await saveScorecard(me, id, b); break;
      case "interview": r = await createInterview(me, id, b); break;
      case "cancel_interview": r = await cancelInterview(me, id, n("interviewId")); break;
      case "delete_file": r = await deleteDocument(me, id, n("fileId")); break;
      default: return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }
  }
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
