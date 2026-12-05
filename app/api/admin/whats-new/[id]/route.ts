// Admin › What's new: change, hide, highlight or delete one note. Highlighting one takes the
// highlight off any other note in the same week.
import { NextResponse } from "next/server";
import { unlink } from "fs/promises";
import { join } from "path";
import { prisma } from "@/lib/prisma";
import { SHOT_DIR } from "@/lib/whatsNew";
import { adminOnly, adminNote, noteFields } from "@/lib/whatsNewAdmin";
import { mondayOfUk, weekSpan } from "@/lib/whatsNewCore";

async function find(params: Promise<{ id: string }>) {
  const id = Number((await params).id);
  return Number.isInteger(id) ? prisma.releaseNote.findUnique({ where: { id } }) : null;
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await adminOnly();
  if ("error" in a) return a.error;
  const n = await find(params);
  if (!n) return NextResponse.json({ error: "Note not found" }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const f = noteFields(b, true);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  const data = f.data;
  if ("highlight" in b) {
    data.highlight = b.highlight === true;
    if (data.highlight) {
      const { from, to } = weekSpan(mondayOfUk((data.shippedAt as Date | undefined) ?? n.shippedAt));
      await prisma.releaseNote.updateMany({ where: { id: { not: n.id }, highlight: true, shippedAt: { gte: from, lt: to } }, data: { highlight: false } });
    }
  }
  const saved = await prisma.releaseNote.update({ where: { id: n.id }, data });
  return NextResponse.json({ note: adminNote(saved) });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await adminOnly();
  if ("error" in a) return a.error;
  const n = await find(params);
  if (!n) return NextResponse.json({ error: "Note not found" }, { status: 404 });
  if (n.key) return NextResponse.json({ error: "This note came with a Hub update, so it would come back. Hide it instead." }, { status: 409 });
  await prisma.releaseNote.delete({ where: { id: n.id } });
  if (n.screenshot) await unlink(join(SHOT_DIR, n.screenshot)).catch(() => {});
  return NextResponse.json({ ok: true });
}
