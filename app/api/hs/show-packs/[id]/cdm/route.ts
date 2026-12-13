// CDM appointment letters on a show's H&S pack (13 Dec 2026): GET the pack's letters (and whether you may
// edit the wording or countersign); POST a new draft { kind, partyName, partyContact?, partyEmail?,
// clientName?, scope?, startDate?, endDate? }.
import { NextResponse } from "next/server";
import { hsAccess } from "@/lib/hsPolicy";
import { canEdit } from "@/lib/hsRa";
import { createLetter, packLetters } from "@/lib/hsCdm";
import { loadPack } from "../../load";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  const access = await hsAccess(r.me.userId, r.me.role);
  return NextResponse.json({ letters: await packLetters(r.pack.id), me: { admin: access.admin, editWording: canEdit(access, r.pack.companyId) } });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  const out = await createLetter(r.pack.id, await req.json().catch(() => ({})), r.me.userId);
  if ("error" in out) return NextResponse.json({ error: out.error }, { status: out.status });
  return NextResponse.json(out, { status: 201 });
}
