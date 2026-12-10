// Group H&S stage 7: add to the library of show risk assessments (admins and PSG's H&S leads). Each is
// written once in the group layout, reviewed, then copied into shows.
import { NextResponse } from "next/server";
import { hsAccess } from "@/lib/hsPolicy";
import { canEdit } from "@/lib/hsRa";
import { newLibraryRa, psgHsCompany } from "@/lib/hsShow";
import { hsStaff } from "../../staff";

export async function POST(req: Request) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const company = await psgHsCompany();
  if (!company || !canEdit(await hsAccess(me.userId, me.role), company.id)) return NextResponse.json({ error: "Only admins and the H&S leads add to the library" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const title = typeof b.title === "string" ? b.title.trim().slice(0, 160) : "";
  if (!title) return NextResponse.json({ error: "What's the activity?" }, { status: 400 });
  const phases = typeof b.phases === "string" && b.phases.trim() ? b.phases.trim().slice(0, 120) : null;
  const ra = await newLibraryRa(company.id, title, phases, b.toWrite === true, me.userId);
  return NextResponse.json({ id: ra.id, ref: ra.ref }, { status: 201 });
}
