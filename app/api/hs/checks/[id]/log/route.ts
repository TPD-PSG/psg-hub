// Group H&S stage 5: log a check (from a phone or the Hub): each line passed or failed, notes and up
// to 4 photos. A failed check needs an action (what's to be done, who, by when); its owner is told.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { addInterval, isUnit, readAnswers } from "@/lib/hsChecksCore";
import { MAX_PHOTOS, readPhotos } from "@/lib/incidents";
import { saveFile } from "@/lib/storage";
import { notify } from "@/lib/clientPortal";
import { loadCheck } from "../../load";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const r = await loadCheck((await ctx.params).id);
  if ("error" in r) return r.error;
  const c = r.d.check;
  if (c.archived) return NextResponse.json({ error: "This check is archived" }, { status: 409 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const a = readAnswers(c.items, b);
  if ("error" in a) return NextResponse.json(a, { status: 400 });
  let doneAt = new Date();
  if (typeof b.doneOn === "string" && b.doneOn) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.doneOn)) return NextResponse.json({ error: "When was it done?" }, { status: 400 });
    doneAt = new Date(`${b.doneOn}T12:00:00Z`);
    if (doneAt.getTime() > Date.now() + 86_400_000) return NextResponse.json({ error: "That date is in the future" }, { status: 400 });
  }
  const notes = typeof b.notes === "string" && b.notes.trim() ? b.notes.trim().slice(0, 2000) : null;
  const ph = readPhotos(b.photos, MAX_PHOTOS);
  if ("error" in ph) return NextResponse.json(ph, { status: 400 });
  let action: { actionText: string; actionOwnerId: number; actionDue: Date } | null = null;
  if (!a.passed) {
    const text = typeof b.actionText === "string" ? b.actionText.trim().slice(0, 500) : "";
    const owner = Number(b.actionOwnerId) || c.ownerId || 0;
    const due = typeof b.actionDue === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.actionDue) ? new Date(`${b.actionDue}T12:00:00Z`) : null;
    if (!text) return NextResponse.json({ error: "It failed: say what needs doing" }, { status: 400 });
    if (!owner || !(await prisma.user.findFirst({ where: { id: owner, role: { in: ["admin", "member"] }, deactivatedAt: null } }))) return NextResponse.json({ error: "It failed: who's sorting it?" }, { status: 400 });
    if (!due) return NextResponse.json({ error: "It failed: by when?" }, { status: 400 });
    action = { actionText: text, actionOwnerId: owner, actionDue: due };
  }
  const nextDue = addInterval(doneAt, c.every, isUnit(c.unit) ? c.unit : "month");
  const rec = await prisma.hsCheckRecord.create({
    data: { checkId: c.id, doneAt, byId: r.me.userId, byName: r.me.name || "Someone", passed: a.passed, answers: JSON.stringify(a.answers), notes, nextDue, ...(action ?? {}) },
  });
  for (const p of ph.photos) {
    const saved = await saveFile("hs-checks", p.name, p.buffer, p.mime);
    await prisma.hsCheckPhoto.create({ data: { recordId: rec.id, name: p.name, mime: p.mime, fileKey: saved.key, data: saved.base64 ?? "" } });
  }
  if (action && action.actionOwnerId !== r.me.userId) {
    await notify([action.actionOwnerId], { kind: "hs_check", title: `Failed check: ${c.name}`, body: `${action.actionText} (by ${action.actionDue.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })})`, link: `/health-safety/checks/${c.id}` }).catch(() => {});
  }
  return NextResponse.json({ id: rec.id, passed: a.passed, nextDue: nextDue.toISOString() }, { status: 201 });
}
