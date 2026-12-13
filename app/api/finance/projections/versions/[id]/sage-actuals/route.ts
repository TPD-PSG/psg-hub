// Finance › Projections (13 Dec 2026): Sage's own P&L figures for the company's year. POST { file, fileName }
// reads a Sage nominal transactions export (CSV or Excel) and keeps its P&L codes by month for the year (every
// version shares them; a new upload replaces the last). DELETE takes them off. The Actual so far tab and the
// downloads set them against the P&L.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { csvRows, readSageActivity } from "@/lib/projectionsSageCore";
import { workbookGrids } from "@/lib/projectionsXlsx";
import { positiveId } from "@/lib/projectionsVersion";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const gone = () => NextResponse.json({ error: "That version isn't there any more" }, { status: 404 });

async function versionOf(ctx: Ctx) {
  const id = positiveId((await ctx.params).id);
  return id ? prisma.projectionVersion.findUnique({ where: { id }, select: { id: true, projectionId: true } }) : null;
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const v = await versionOf(ctx);
  if (!v) return gone();
  const b = await req.json().catch(() => ({})) as { file?: unknown; fileName?: unknown };
  const m = typeof b.file === "string" ? b.file.match(/^data:[^;,]*;base64,([\s\S]*)$/) : null;
  const buf = Buffer.from(m ? m[1] : String(b.file ?? ""), "base64");
  if (!buf.length) return NextResponse.json({ error: "Choose the Sage export" }, { status: 400 });
  if (buf.length > 15 * 1024 * 1024) return NextResponse.json({ error: "That file is too big: export one year at a time" }, { status: 400 });
  const fileName = String(b.fileName ?? "Sage export").slice(0, 120);
  let rows: (string | number | null | undefined)[][];
  try {
    if (buf.subarray(0, 2).toString() === "PK") rows = (await workbookGrids(buf))[0]?.grid.map(r => r.map(c => (c instanceof Date ? c.toISOString() : typeof c === "boolean" ? String(c) : c))) ?? [];
    else rows = csvRows(buf.toString("utf8").replace(/^﻿/, ""));
  } catch { return NextResponse.json({ error: "Couldn't open that file. Export it from Sage as a CSV." }, { status: 400 }); }
  const r = readSageActivity(rows);
  if ("error" in r) return NextResponse.json(r, { status: 400 });
  const by = await prisma.user.findUnique({ where: { id: who.userId }, select: { name: true } });
  await prisma.projection.update({ where: { id: v.projectionId }, data: { sageActuals: JSON.stringify({ file: fileName, at: new Date().toISOString(), by: by?.name ?? null, from: r.from, to: r.to, rows: r.rows, byCode: r.byCode }) } });
  return NextResponse.json({ ok: true, rows: r.rows, from: r.from, to: r.to, codes: Object.keys(r.byCode).length, skipped: r.skipped });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const v = await versionOf(ctx);
  if (!v) return gone();
  await prisma.projection.update({ where: { id: v.projectionId }, data: { sageActuals: "{}" } });
  return NextResponse.json({ ok: true });
}
