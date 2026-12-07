// Replacing TeamTrack, stage 1a: add a ticket or certificate to a person, with an optional scanned copy.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saveFile } from "@/lib/storage";
import { isoDay, isQualKind } from "@/lib/crewCore";
import { crewProfile, crewUser, QUAL_FILE_MAX, QUAL_FILE_TYPES } from "@/lib/crewPeople";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await crewUser();
  if ("error" in me) return me.error;
  const crewId = Number((await params).id);
  if (!Number.isInteger(crewId) || !(await prisma.crew.findUnique({ where: { id: crewId }, select: { id: true } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Fill in the form first" }, { status: 400 });
  const kind = form.get("kind");
  const title = String(form.get("title") ?? "").trim().slice(0, 80);
  if (!isQualKind(kind)) return NextResponse.json({ error: "Pick what kind of qualification it is" }, { status: 400 });
  if (!title) return NextResponse.json({ error: "Say what it's called, as on the card" }, { status: 400 });
  const issued = form.get("issuedAt") ? isoDay(form.get("issuedAt")) : null;
  const expires = form.get("expiresAt") ? isoDay(form.get("expiresAt")) : null;
  if ((form.get("issuedAt") && !issued) || (form.get("expiresAt") && !expires)) return NextResponse.json({ error: "One of the dates isn't a real date" }, { status: 400 });
  if (issued && expires && expires < issued) return NextResponse.json({ error: "It can't run out before it was issued" }, { status: 400 });

  const file = form.get("file");
  let stored: { key: string | null; base64: string | null } | null = null;
  if (file instanceof File && file.size > 0) {
    if (!QUAL_FILE_TYPES.includes(file.type)) return NextResponse.json({ error: "Upload a PDF or a photo" }, { status: 400 });
    if (file.size > QUAL_FILE_MAX) return NextResponse.json({ error: "That file is over 10 MB" }, { status: 400 });
    stored = await saveFile("crew-qualifications", file.name, await file.arrayBuffer(), file.type);
  }
  await prisma.crewQualification.create({
    data: {
      crewId, kind, title,
      number: String(form.get("number") ?? "").trim().slice(0, 60) || null,
      issuedAt: issued ? new Date(`${issued}T00:00:00Z`) : null,
      expiresAt: expires ? new Date(`${expires}T00:00:00Z`) : null,
      ...(stored && file instanceof File ? { fileName: file.name.slice(0, 120), mime: file.type, fileKey: stored.key, data: stored.base64 ?? "" } : {}),
      addedById: me.userId || null,
    },
  });
  return NextResponse.json(await crewProfile(crewId, me.canEdit), { status: 201 });
}
