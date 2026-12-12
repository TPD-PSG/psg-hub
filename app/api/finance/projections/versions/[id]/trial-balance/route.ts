// Finance › Projections stage 3 (13 Dec 2026): load last year end's figures from a Sage trial balance
// (CSV or .xlsx). They're kept for the company's year (every version shares them); "setCash" also puts the
// trial balance's bank and VAT into this version's cash and VAT at the start.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { readTrialBalance } from "@/lib/projectionsPL";
import { workbookGrids } from "@/lib/projectionsXlsx";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** A small CSV reader: quoted fields, commas inside quotes, doubled quotes. */
function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const id = Number((await ctx.params).id);
  const v = Number.isInteger(id) && id > 0 ? await prisma.projectionVersion.findUnique({ where: { id }, select: { id: true, projectionId: true } }) : null;
  if (!v) return NextResponse.json({ error: "That version isn't there any more" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as { file?: unknown; fileName?: unknown; setCash?: unknown };
  const m = typeof b.file === "string" ? b.file.match(/^data:[^;,]*;base64,([\s\S]*)$/) : null;
  const buf = Buffer.from(m ? m[1] : String(b.file ?? ""), "base64");
  if (!buf.length) return NextResponse.json({ error: "Choose the trial balance file" }, { status: 400 });
  if (buf.length > 4 * 1024 * 1024) return NextResponse.json({ error: "That file is too big for a trial balance" }, { status: 400 });
  const fileName = String(b.fileName ?? "trial balance").slice(0, 120);
  let rows: (string | number | null | undefined)[][];
  try {
    if (buf.subarray(0, 2).toString() === "PK") rows = (await workbookGrids(buf))[0]?.grid.map(r => r.map(c => (c instanceof Date ? c.toISOString() : typeof c === "boolean" ? String(c) : c))) ?? [];
    else rows = csvRows(buf.toString("utf8").replace(/^﻿/, ""));
  } catch { return NextResponse.json({ error: "Couldn't open that file. Export the trial balance from Sage as a CSV." }, { status: 400 }); }
  const tb = readTrialBalance(rows);
  if ("error" in tb) return NextResponse.json(tb, { status: 400 });
  await prisma.$transaction([
    prisma.projection.update({ where: { id: v.projectionId }, data: { startBalances: JSON.stringify(tb.start), startSource: `Sage trial balance: ${fileName}` } }),
    ...(b.setCash === true ? [prisma.projectionVersion.update({ where: { id: v.id }, data: { openingBalance: tb.bank, openingVat: tb.vat } })] : []),
  ]);
  return NextResponse.json({ ok: true, codes: tb.codes, bank: tb.bank, vat: tb.vat, reserves: tb.reserves, start: tb.start });
}
