// CDM appointment letter wording (13 Dec 2026): GET the four templates (PSG staff); PUT { kind, body } to
// change one (admins and H&S leads; an empty body puts the Hub's own wording back).
import { NextResponse } from "next/server";
import { hsAccess } from "@/lib/hsPolicy";
import { saveTemplate, templates } from "@/lib/hsCdm";
import { hsStaff } from "../staff";

export async function GET() {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  return NextResponse.json(await templates());
}

export async function PUT(req: Request) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const a = await hsAccess(me.userId, me.role);
  if (!a.admin && !a.groupLead && !a.companyIds.length) return NextResponse.json({ error: "Only admins and H&S leads change the wording" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const out = await saveTemplate(b.kind, b.body, me.userId);
  if ("error" in out) return NextResponse.json({ error: out.error }, { status: out.status });
  return NextResponse.json(out);
}
