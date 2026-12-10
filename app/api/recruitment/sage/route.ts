// Recruitment stage 6 (10 Dec 2026): the one-off move from Sage HR. Admins only.
// GET the page; POST multipart "file" (a snapshot) or { action: "check" } reads Sage;
// { action: "company", id, sageId, company } sets a job's company; { action: "import", id } moves it across.
import { NextResponse } from "next/server";
import { recMe } from "@/lib/recruitment";
import { checkSage, runSageImport, sageImportPage, setSageCompany } from "@/lib/recruitmentSage";

export async function GET() {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const r = await sageImportPage(me);
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}

export async function POST(req: Request) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  if ((req.headers.get("content-type") ?? "").startsWith("multipart/")) {
    const f = (await req.formData().catch(() => null))?.get("file");
    if (!(f instanceof File) || f.size > 50 * 1024 * 1024) return NextResponse.json({ error: "Choose a snapshot file (up to 50 MB)" }, { status: 400 });
    const r = await checkSage(me, await f.text());
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
  }
  const b = (await req.json().catch(() => ({}))) ?? {};
  const r = b.action === "check" ? await checkSage(me, null)
    : b.action === "company" ? await setSageCompany(me, Number(b.id), String(b.sageId ?? ""), String(b.company ?? ""))
    : b.action === "import" ? await runSageImport(me, Number(b.id))
    : { error: "Unknown action", status: 400 };
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
