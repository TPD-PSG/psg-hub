// Storage (10 Dec 2026): ground plans behind the site map, one per map area. Admins only.
//  POST { areaId, dataUrl, name, width, height }: put a plan behind an area (replaces any there)
//  PATCH { areaId, opacity }: how strongly it shows
//  DELETE ?areaId=: take it away
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { removeFile, saveFile } from "@/lib/storage";
import { mapAreas, PLAN_SELECT, storageAdmin } from "@/lib/storageServer";

export const dynamic = "force-dynamic";
const MAX = 10 * 1024 * 1024;
const TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

async function areaOk(areaId: unknown) {
  if (typeof areaId !== "string") return null;
  return (await mapAreas()).find(a => a.id === areaId && a.kind !== "fence") ?? null;
}

export async function POST(req: NextRequest) {
  const v = await storageAdmin();
  if ("error" in v) return v.error;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const area = await areaOk(b.areaId);
  if (!area) return NextResponse.json({ error: "Pick the building or area the plan goes behind" }, { status: 400 });
  const m = typeof b.dataUrl === "string" ? /^data:([^;,]+);base64,([A-Za-z0-9+/=]+)$/.exec(b.dataUrl) : null;
  if (!m || !TYPES.has(m[1])) return NextResponse.json({ error: "Upload the plan as a PNG, JPG or WebP image. For a PDF, save the page as an image first." }, { status: 400 });
  const buf = Buffer.from(m[2], "base64");
  if (!buf.length || buf.length > MAX) return NextResponse.json({ error: "The plan image must be under 10 MB" }, { status: 400 });
  const width = Number(b.width), height = Number(b.height);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 10 || height < 10 || width > 20000 || height > 20000) return NextResponse.json({ error: "That image couldn't be read" }, { status: 400 });
  const name = (typeof b.name === "string" && b.name.trim() ? b.name.trim() : "plan").slice(0, 120);
  const saved = await saveFile("storage-plans", name, buf, m[1]);
  const old = await prisma.storageMapPlan.findUnique({ where: { areaId: area.id }, select: { fileKey: true } });
  const data = { name, mime: m[1], fileKey: saved.key, data: saved.base64, width, height, uploadedById: v.userId };
  const plan = await prisma.storageMapPlan.upsert({ where: { areaId: area.id }, create: { areaId: area.id, ...data }, update: data, select: PLAN_SELECT });
  if (old?.fileKey) await removeFile(old.fileKey).catch(() => {});
  return NextResponse.json({ plan }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const v = await storageAdmin();
  if ("error" in v) return v.error;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const opacity = Number(b.opacity);
  if (typeof b.areaId !== "string" || !Number.isFinite(opacity) || opacity < 0.1 || opacity > 1) return NextResponse.json({ error: "Opacity is from 0.1 to 1" }, { status: 400 });
  const plan = await prisma.storageMapPlan.update({ where: { areaId: b.areaId }, data: { opacity: Math.round(opacity * 100) / 100 }, select: PLAN_SELECT }).catch(() => null);
  if (!plan) return NextResponse.json({ error: "No plan behind that area" }, { status: 404 });
  return NextResponse.json({ plan });
}

export async function DELETE(req: NextRequest) {
  const v = await storageAdmin();
  if ("error" in v) return v.error;
  const areaId = req.nextUrl.searchParams.get("areaId") ?? "";
  const plan = await prisma.storageMapPlan.findUnique({ where: { areaId }, select: { id: true, fileKey: true } });
  if (!plan) return NextResponse.json({ error: "No plan behind that area" }, { status: 404 });
  await prisma.storageMapPlan.delete({ where: { id: plan.id } });
  await removeFile(plan.fileKey).catch(() => {});
  return NextResponse.json({ deleted: true });
}
