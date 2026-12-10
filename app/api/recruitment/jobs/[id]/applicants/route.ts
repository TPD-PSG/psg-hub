// Recruitment stage 3 (10 Dec 2026): act on a job's applicants. JSON { action: move, ids, to } |
// { action: email, ids, subject, body } | { action: disqualify, ids, reason, email: none | subject+body }.
// A form (multipart) adds an applicant by hand: name, email, phone, source, consent, cv.
import { NextResponse } from "next/server";
import { recMe } from "@/lib/recruitment";
import { addApplicant, disqualify, emailApplicants, moveApplicants } from "@/lib/recruitmentBoard";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Ctx) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const jobId = Number((await params).id);
  let r;
  if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: "That form didn't come through" }, { status: 400 });
    const fields: Record<string, unknown> = {};
    let cv = null;
    for (const [k, v] of form.entries()) {
      if (typeof v === "string") fields[k] = v;
      else if (k === "cv" && v.size) cv = { name: v.name || "CV", type: v.type || "application/octet-stream", size: v.size, buffer: Buffer.from(await v.arrayBuffer()) };
    }
    r = await addApplicant(me, jobId, fields, cv);
  } else {
    const b = (await req.json().catch(() => ({}))) ?? {};
    if (b.action === "move") r = await moveApplicants(me, jobId, b.ids, b.to);
    else if (b.action === "email") r = await emailApplicants(me, jobId, b);
    else if (b.action === "disqualify") r = await disqualify(me, jobId, b);
    else return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
