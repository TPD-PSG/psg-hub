// Replacing TeamTrack, stage 1a: change the dates or number on a qualification, or remove it (and its copy).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { removeFile } from "@/lib/storage";
import { isoDay } from "@/lib/crewCore";
import { crewProfile, crewUser } from "@/lib/crewPeople";

async function find(raw: string) {
  const id = Number(raw);
  return Number.isInteger(id) ? prisma.crewQualification.findUnique({ where: { id }, select: { id: true, crewId: true, fileKey: true, issuedAt: true, expiresAt: true } }) : null;
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ qid: string }> }) {
  const me = await crewUser();
  if ("error" in me) return me.error;
  const q = await find((await params).qid);
  if (!q) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const data: { title?: string; number?: string | null; issuedAt?: Date | null; expiresAt?: Date | null } = {};
  if ("title" in body) {
    const t = String(body.title ?? "").trim().slice(0, 80);
    if (!t) return NextResponse.json({ error: "The name can't be blank" }, { status: 400 });
    data.title = t;
  }
  if ("number" in body) data.number = String(body.number ?? "").trim().slice(0, 60) || null;
  for (const k of ["issuedAt", "expiresAt"] as const) {
    if (!(k in body)) continue;
    if (!body[k]) { data[k] = null; continue; }
    const d = isoDay(body[k]);
    if (!d) return NextResponse.json({ error: "One of the dates isn't a real date" }, { status: 400 });
    data[k] = new Date(`${d}T00:00:00Z`);
  }
  const issued = "issuedAt" in data ? data.issuedAt : q.issuedAt;
  const expires = "expiresAt" in data ? data.expiresAt : q.expiresAt;
  if (issued && expires && expires < issued) return NextResponse.json({ error: "It can't run out before it was issued" }, { status: 400 });
  await prisma.crewQualification.update({ where: { id: q.id }, data });
  return NextResponse.json(await crewProfile(q.crewId, me.canEdit));
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ qid: string }> }) {
  const me = await crewUser();
  if ("error" in me) return me.error;
  const q = await find((await params).qid);
  if (!q) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.crewQualification.delete({ where: { id: q.id } });
  await removeFile(q.fileKey);
  return NextResponse.json(await crewProfile(q.crewId, me.canEdit));
}
