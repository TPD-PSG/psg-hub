// Crew app (stage 3d, 7 Dec 2026): their own tickets. GET the list; POST a new one (form: kind, title,
// number, issuedAt, expiresAt, file = a photo or PDF of the card); DELETE ?id= one they added.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saveFile, removeFile } from "@/lib/storage";
import { isoDay, isQualKind } from "@/lib/crewCore";
import { QUAL_FILE_MAX, QUAL_FILE_TYPES } from "@/lib/crewPeople";
import { crewAppUser } from "@/lib/crewApp";
import { myTickets } from "@/lib/crewAppMe";

export const dynamic = "force-dynamic";
const MAX_TICKETS = 40;

export async function GET() {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  return NextResponse.json(await myTickets(u.crew.id, u.userId));
}

export async function POST(req: NextRequest) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  if ((await prisma.crewQualification.count({ where: { crewId: u.crew.id } })) >= MAX_TICKETS) return NextResponse.json({ error: "That's a lot of tickets: ask the office to tidy them up" }, { status: 409 });
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Fill in the form first" }, { status: 400 });
  const kind = form.get("kind");
  const title = String(form.get("title") ?? "").trim().slice(0, 80);
  if (!isQualKind(kind)) return NextResponse.json({ error: "Pick what kind of ticket it is" }, { status: 400 });
  if (!title) return NextResponse.json({ error: "Say what it's called, as on the card" }, { status: 400 });
  const issued = form.get("issuedAt") ? isoDay(form.get("issuedAt")) : null;
  const expires = form.get("expiresAt") ? isoDay(form.get("expiresAt")) : null;
  if ((form.get("issuedAt") && !issued) || (form.get("expiresAt") && !expires)) return NextResponse.json({ error: "One of the dates isn't a real date" }, { status: 400 });
  if (issued && expires && expires < issued) return NextResponse.json({ error: "It can't run out before it was issued" }, { status: 400 });
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Add a photo or PDF of the card" }, { status: 400 });
  if (!QUAL_FILE_TYPES.includes(file.type)) return NextResponse.json({ error: "Upload a PDF or a photo" }, { status: 400 });
  if (file.size > QUAL_FILE_MAX) return NextResponse.json({ error: "That file is over 10 MB" }, { status: 400 });
  const stored = await saveFile("crew-qualifications", file.name, await file.arrayBuffer(), file.type);
  await prisma.crewQualification.create({
    data: {
      crewId: u.crew.id, kind, title,
      number: String(form.get("number") ?? "").trim().slice(0, 60) || null,
      issuedAt: issued ? new Date(`${issued}T00:00:00Z`) : null,
      expiresAt: expires ? new Date(`${expires}T00:00:00Z`) : null,
      fileName: file.name.slice(0, 120), mime: file.type, fileKey: stored.key, data: stored.base64 ?? "",
      addedById: u.userId,
    },
  });
  return NextResponse.json(await myTickets(u.crew.id, u.userId), { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const id = Number(req.nextUrl.searchParams.get("id"));
  const q = Number.isInteger(id) ? await prisma.crewQualification.findFirst({ where: { id, crewId: u.crew.id } }) : null;
  if (!q) return NextResponse.json({ error: "That ticket isn't one of yours" }, { status: 404 });
  if (q.addedById !== u.userId) return NextResponse.json({ error: "The office added that one: ask them to change it" }, { status: 403 });
  await prisma.crewQualification.delete({ where: { id: q.id } });
  await removeFile(q.fileKey).catch(() => null);
  return NextResponse.json(await myTickets(u.crew.id, u.userId));
}
