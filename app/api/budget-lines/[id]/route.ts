import { NextRequest, NextResponse } from "next/server";
import { audit, describeChanges } from "@/lib/audit";
import { blanked } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { afterBudgetChange } from "@/lib/budgetAlerts";
import { auth } from "@/auth";
import { requireRecordAccess } from "@/lib/access";
import { money } from "@/lib/parse";
import { removeFile } from "@/lib/storage";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as { role?: string }).role;
  if (role !== "admin" && role !== "member") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;

  const rec = await requireRecordAccess("budgetLine", id);

  if ("error" in rec) return rec.error;
  const body = await req.json().catch(() => ({}));
  const blank = blanked(body, { department: "The department can't be blank", description: "The description can't be blank" });
  if (blank) return blank;
  const before = await prisma.budgetLine.findUnique({ where: { id: Number(id) }, select: { department: true, description: true, nominalCode: true, budgeted: true, notes: true } });
  const line = await prisma.budgetLine.update({
    where: { id: Number(id) },
    data: {
      department: body.department,
      description: body.description,
      nominalCode: body.nominalCode || null,
      budgeted: (money(body.budgeted) ?? 0),
      notes: body.notes || null,
    },
  });
  await afterBudgetChange(line.productionId);
  const detail = before ? describeChanges(before, line, { department: "department", description: "description", nominalCode: "nominal code", budgeted: "budget", notes: "notes" }, ["budgeted"]) : "";
  if (detail) {
    const show = await prisma.production.findUnique({ where: { id: line.productionId }, select: { name: true } });
    await audit({ area: "budget", action: "budget line changed", targetType: "budgetLine", targetId: line.id, productionId: line.productionId, label: `${line.department} · ${line.description} (${show?.name ?? "a show"})`, detail }, session);
  }
  return NextResponse.json(line);
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as { role?: string }).role;
  if (role !== "admin" && role !== "member") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;

  const rec = await requireRecordAccess("budgetLine", id);

  if ("error" in rec) return rec.error;
  // Its expenses and their receipts go with it; note the R2 files first
  const docs = await prisma.spendDocument.findMany({ where: { expense: { budgetLineId: Number(id) } }, select: { fileKey: true } });
  const gone = await prisma.budgetLine.delete({ where: { id: Number(id) }, select: { productionId: true, department: true, description: true, budgeted: true, production: { select: { name: true } } } });
  await audit({ area: "budget", action: "budget line deleted", targetType: "budgetLine", targetId: Number(id), productionId: gone.productionId, label: `${gone.department} · ${gone.description} (${gone.production?.name ?? "a show"})`, detail: `budget was £${gone.budgeted.toLocaleString("en-GB")}${docs.length ? `; ${docs.length} receipt${docs.length === 1 ? "" : "s"} went with it` : ""}` }, session);
  await afterBudgetChange(gone.productionId);
  for (const d of docs) await removeFile(d.fileKey);
  return NextResponse.json({ ok: true });
}
