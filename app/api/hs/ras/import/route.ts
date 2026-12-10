// Group H&S stage 3 (10 Dec 2026): bring the TWS RAMS 26 Word files into the register. Each file
// becomes one assessment in the group layout; one already in the register (same ref) is left alone.
// Signed on paper by the assessor → in force, waiting to be countersigned in the Hub; otherwise a draft.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canEdit, hsAccess } from "@/lib/hsRa";
import { parseRamsDocx } from "@/lib/hsRaImport";
import { nextRef } from "@/lib/hsRaCore";
import { hsStaff } from "../../staff";

const MAX = 5 * 1024 * 1024;

export async function POST(req: Request) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Attach the Word files" }, { status: 400 });
  const company = await prisma.hsCompany.findUnique({ where: { id: Number(form.get("companyId")) || 0 }, select: { id: true, code: true, name: true } });
  if (!company) return NextResponse.json({ error: "Pick the company" }, { status: 400 });
  if (!canEdit(await hsAccess(me.userId, me.role), company.id)) return NextResponse.json({ error: `Only admins and the H&S leads import ${company.name}'s assessments` }, { status: 403 });
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 80);
  if (!files.length) return NextResponse.json({ error: "Attach the Word files" }, { status: 400 });

  const results: { file: string; ok: boolean; ref?: string; id?: number; note: string }[] = [];
  for (const f of files) {
    if (!/\.docx$/i.test(f.name) || f.size > MAX) { results.push({ file: f.name, ok: false, note: "Not a Word (.docx) file under 5 MB" }); continue; }
    try {
      const p = await parseRamsDocx(Buffer.from(await f.arrayBuffer()), f.name);
      const refs = (await prisma.hsRiskAssessment.findMany({ where: { ref: { startsWith: `${company.code} ` } }, select: { ref: true } })).map(r => r.ref);
      const ref = p.ref && company.code === "TWS" ? p.ref : nextRef(company.code, refs);
      if (refs.includes(ref)) { results.push({ file: f.name, ok: false, ref, note: "Already in the register: left as it is" }); continue; }
      const signed = !!(p.assessedName && p.assessedAt);
      const ra = await prisma.hsRiskAssessment.create({ data: {
        companyId: company.id, ref, title: p.title.slice(0, 160), location: p.location, description: p.description, affected: JSON.stringify(p.affected),
        status: signed ? "current" : "draft", reviewDue: p.reviewDue, createdById: me.userId, importedFrom: f.name.slice(0, 200),
        assessedName: signed ? p.assessedName : null, assessedPosition: p.assessedPosition, assessedAt: signed ? p.assessedAt : null,
        hazards: { create: [{ sortOrder: 1, hazard: p.hazard.hazard.slice(0, 2000), likelihood: p.hazard.likelihood ?? 0, severity: p.hazard.severity ?? 0, controls: p.hazard.controls, furtherAction: p.hazard.furtherAction, revisedLikelihood: p.hazard.revisedLikelihood, revisedSeverity: p.hazard.revisedSeverity }] },
      } });
      results.push({ file: f.name, ok: true, ref, id: ra.id, note: signed ? `In force (signed on paper by ${p.assessedName}); countersign it in the Hub` : "Added as a draft (not signed in the file)" });
    } catch (e) {
      results.push({ file: f.name, ok: false, note: e instanceof Error ? e.message : "Couldn't read it" });
    }
  }
  return NextResponse.json({ results, added: results.filter(r => r.ok).length });
}
