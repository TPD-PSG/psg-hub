// Group H&S import (11 Dec 2026): save the risk assessments ticked on the check screen to the company's
// register, a show's H&S pack (in the phase picked for each) or the library of show RAs.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canEdit, hsAccess } from "@/lib/hsRa";
import { psgHsCompany } from "@/lib/hsShow";
import { cleanImported, isTarget, phaseOrGuess, type ImportedRa } from "@/lib/hsRaImportCore";
import { saveToLibrary, saveToPack, saveToRegister } from "@/lib/hsRaImportSave";
import type { PhaseKey } from "@/lib/hsShowCore";
import { hsStaff } from "../../../staff";
import { loadPack } from "../../../show-packs/load";

export async function POST(req: Request) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const b = await req.json().catch(() => ({}));
  if (!isTarget(b.target)) return NextResponse.json({ error: "Pick where they go" }, { status: 400 });
  const items: { ra: ImportedRa; phase: PhaseKey }[] = [];
  for (const x of Array.isArray(b.ras) ? b.ras.slice(0, 120) : []) { const ra = cleanImported(x); if (ra && ra.hazards.length) items.push({ ra, phase: phaseOrGuess(x?.phase, ra.title) }); }
  if (!items.length) return NextResponse.json({ error: "Tick at least one risk assessment with hazards in it" }, { status: 400 });
  const fileName = typeof b.fileName === "string" && b.fileName.trim() ? b.fileName.trim().slice(0, 150) : "Imported file";

  if (b.target === "register") {
    const company = await prisma.hsCompany.findUnique({ where: { id: Number(b.companyId) || 0 }, select: { id: true, code: true, name: true } });
    if (!company) return NextResponse.json({ error: "Pick the company" }, { status: 400 });
    if (!canEdit(await hsAccess(me.userId, me.role), company.id)) return NextResponse.json({ error: `Only admins and the H&S leads import ${company.name}'s assessments` }, { status: 403 });
    const results = await saveToRegister(company, items.map(i => i.ra), fileName, me.userId);
    return NextResponse.json({ results, added: results.filter(r => r.ok).length });
  }
  if (b.target === "library") {
    const company = await psgHsCompany();
    if (!company || !canEdit(await hsAccess(me.userId, me.role), company.id)) return NextResponse.json({ error: "Only admins and the H&S leads add to the library" }, { status: 403 });
    const results = await saveToLibrary(company.id, items, fileName, me.userId);
    return NextResponse.json({ results, added: results.filter(r => r.ok).length });
  }
  const r = await loadPack(String(Number(b.packId) || 0));
  if (r instanceof NextResponse) return r;
  const results = await saveToPack(r.pack, items, fileName, r.me.userId);
  return NextResponse.json({ results, added: results.filter(r => r.ok).length });
}
