// Group H&S stage 5: a failed check's action is done (its owner, a lead, or the company's H&S lead).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadCheck } from "../../load";

export async function PATCH(req: Request, ctx: { params: Promise<{ rid: string }> }) {
  const rid = Number((await ctx.params).rid);
  const rec = Number.isInteger(rid) ? await prisma.hsCheckRecord.findUnique({ where: { id: rid }, select: { id: true, checkId: true } }) : null;
  if (!rec) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = await loadCheck(String(rec.checkId));
  if ("error" in r) return r.error;
  const row = r.d.records.find(x => x.id === rec.id);
  if (!row?.action) return NextResponse.json({ error: "That check passed: there's no action" }, { status: 400 });
  if (row.action.doneAt) return NextResponse.json({ error: "Already done" }, { status: 409 });
  if (!row.action.canClose) return NextResponse.json({ error: "Only the person it's down to, or an H&S lead, marks it done" }, { status: 403 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 1000) : null;
  await prisma.hsCheckRecord.update({ where: { id: rec.id }, data: { actionDoneAt: new Date(), actionDoneById: r.me.userId, actionNote: note } });
  return NextResponse.json({ ok: true });
}
