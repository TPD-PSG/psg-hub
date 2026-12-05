// Admin › What's new: a note's screenshot (PNG, JPG or WebP, up to 5 MB). POST a file as "shot"; DELETE removes it.
import { NextResponse } from "next/server";
import { mkdir, unlink, writeFile } from "fs/promises";
import { join } from "path";
import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { SHOT_DIR } from "@/lib/whatsNew";
import { adminOnly, adminNote } from "@/lib/whatsNewAdmin";

function kindOf(b: Buffer): "png" | "jpg" | "webp" | null {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP") return "webp";
  return null;
}

async function find(params: Promise<{ id: string }>) {
  const id = Number((await params).id);
  return Number.isInteger(id) ? prisma.releaseNote.findUnique({ where: { id } }) : null;
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await adminOnly();
  if ("error" in a) return a.error;
  const n = await find(params);
  if (!n) return NextResponse.json({ error: "Note not found" }, { status: 404 });
  const file = (await req.formData().catch(() => null))?.get("shot");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a picture" }, { status: 400 });
  if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: "Up to 5 MB" }, { status: 400 });
  const buf = Buffer.from(await file.arrayBuffer());
  const ext = kindOf(buf);
  if (!ext) return NextResponse.json({ error: "A PNG, JPG or WebP picture, please" }, { status: 400 });
  const name = `${randomBytes(16).toString("hex")}.${ext}`;
  try {
    await mkdir(SHOT_DIR, { recursive: true });
    await writeFile(join(SHOT_DIR, name), buf);
  } catch (e) {
    console.error("[whats-new] screenshot", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "The picture couldn't be saved. Try again, or ask for help on the Help desk." }, { status: 500 });
  }
  if (n.screenshot) await unlink(join(SHOT_DIR, n.screenshot)).catch(() => {});
  const saved = await prisma.releaseNote.update({ where: { id: n.id }, data: { screenshot: name } });
  return NextResponse.json({ note: adminNote(saved) });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await adminOnly();
  if ("error" in a) return a.error;
  const n = await find(params);
  if (!n) return NextResponse.json({ error: "Note not found" }, { status: 404 });
  if (n.screenshot) await unlink(join(SHOT_DIR, n.screenshot)).catch(() => {});
  const saved = await prisma.releaseNote.update({ where: { id: n.id }, data: { screenshot: null } });
  return NextResponse.json({ note: adminNote(saved) });
}
