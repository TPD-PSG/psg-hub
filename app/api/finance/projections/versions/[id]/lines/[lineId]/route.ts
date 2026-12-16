// Finance › Projections stage 2 (13 Dec 2026): change or delete one line of a version.
// PATCH takes any of: { week, amount } (one typed week), { amounts } (every week), { name, nominalCode,
// partEntityId, vat }, { rule, data } (typed / repeat / percent). Turning a rule back to typed keeps the
// figures it was giving, so they can be changed week by week.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { lockCheck } from "@/lib/projectionsLock";
import { checkRule } from "@/lib/projectionsCash";
import type { Section } from "@/lib/projectionsCore";
import { isLoanLine } from "@/lib/projectionsPL";
import { checkCode, checkPart, checkOther } from "@/lib/projectionsLines";
import { gridOf, loadVersion, parseArr, ruleOf } from "@/lib/projectionsVersion";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string; lineId: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const money = (v: unknown) => { const n = Number(v); return v !== null && v !== "" && Number.isFinite(n) && Math.abs(n) <= 1e9 ? Math.round(n * 100) / 100 : null; };

async function find(ctx: Ctx) {
  const { id, lineId } = await ctx.params;
  const vid = Number(id), lid = Number(lineId);
  if (!(Number.isInteger(vid) && vid > 0 && Number.isInteger(lid) && lid > 0)) return null;
  const v = await loadVersion(vid);
  const line = v?.lines.find(l => l.id === lid);
  return v && line ? { v, line } : null;
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const locked = await lockCheck((await ctx.params).id);
  if (locked) return locked;
  const f = await find(ctx);
  if (!f) return bad("That line isn't there any more", 404);
  const { v, line } = f;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  // 16 Dec 2026 (Toby: "can i reorder lines on the cashflow sheet"): { move: "up" | "down" } swaps the line with
  // the one next to it in its section; every line of the version is then numbered again in order
  // a note on one cell, one week of this line (16 Dec 2026): { cellNote: { week, text } }; empty text removes it
  if (b.cellNote !== undefined) {
    const n = b.cellNote as { week?: unknown; text?: unknown } | null;
    const week = Number(n?.week);
    if (!Number.isInteger(week) || week < 0 || week >= v.weeks) return bad("That week isn't in this version");
    let notes: Record<string, string> = {};
    try { const o = JSON.parse(line.cellNotes ?? "{}"); if (o && typeof o === "object" && !Array.isArray(o)) notes = o; } catch { notes = {}; }
    const text = String(n?.text ?? "").trim().slice(0, 1000);
    if (text) notes[String(week)] = text; else delete notes[String(week)];
    await prisma.projectionLine.update({ where: { id: line.id }, data: { cellNotes: Object.keys(notes).length ? JSON.stringify(notes) : null } });
    return NextResponse.json({ ok: true });
  }
  if (b.move !== undefined) {
    if (b.move !== "up" && b.move !== "down") return bad("Move the line up or down");
    const all = [...v.lines];
    const same = all.filter(l => l.section === line.section);
    const at = same.findIndex(l => l.id === line.id), next = same[at + (b.move === "up" ? -1 : 1)];
    if (!next) return NextResponse.json({ ok: true });
    const i = all.findIndex(l => l.id === line.id), j = all.findIndex(l => l.id === next.id);
    [all[i], all[j]] = [all[j], all[i]];
    await prisma.$transaction(all.map((l, n) => prisma.projectionLine.update({ where: { id: l.id }, data: { sortOrder: n + 1 } })));
    return NextResponse.json({ ok: true });
  }
  const data: { note?: string | null; name?: string; nominalCode?: string; partEntityId?: number | null; otherEntityId?: number | null; loanRate?: number | null; loanOwed?: number | null; vat?: boolean; amounts?: string; rule?: string; ruleData?: string | null } = {};
  const typed = ruleOf(line).rule === "typed";

  if (b.week !== undefined) {
    const w = Number(b.week), amount = money(b.amount);
    if (!Number.isInteger(w) || w < 0 || w >= v.weeks) return bad("That week isn't in this version");
    if (amount == null) return bad("Give the amount as a number");
    if (!typed) return bad("This line is worked out by its rule. Change it to typed to put in weekly figures.");
    const a = parseArr<number>(line.amounts, []);
    while (a.length < v.weeks) a.push(0);
    a[w] = amount;
    data.amounts = JSON.stringify(a);
  }
  if (b.amounts !== undefined) {
    if (!Array.isArray(b.amounts) || b.amounts.length !== v.weeks) return bad(`Give ${v.weeks} weekly figures`);
    const a = b.amounts.map(money);
    if (a.some(x => x == null)) return bad("Every weekly figure must be a number");
    if (!typed) return bad("This line is worked out by its rule. Change it to typed to put in weekly figures.");
    data.amounts = JSON.stringify(a);
  }
  if (b.name !== undefined) {
    const name = String(b.name ?? "").trim().slice(0, 80);
    if (!name) return bad("Give the line a name");
    data.name = name;
  }
  if (b.note !== undefined) data.note = String(b.note ?? "").trim().slice(0, 2000) || null;
  if (b.nominalCode !== undefined) {
    const c = await checkCode(line.section as Section, b.nominalCode, v.projection.entityId);
    if ("error" in c) return bad(c.error);
    data.nominalCode = c.code;
  }
  const part = await checkPart(v.projection.entityId, b.partEntityId);
  if ("error" in part) return bad(part.error);
  if (part.part !== undefined) data.partEntityId = part.part;
  const other = await checkOther(v.projection.entityId, b.otherEntityId);
  if ("error" in other) return bad(other.error);
  if (other.other !== undefined) data.otherEntityId = other.other;
  if (b.vat !== undefined) data.vat = b.vat === true;
  // a loan repayment's interest rate and what's owed at the start (blank: no split)
  for (const [k, max, what] of [["loanRate", 50, "The interest rate"], ["loanOwed", 1e9, "What's owed"]] as const) {
    if (b[k] === undefined) continue;
    if (b[k] === null || b[k] === "") { data[k] = null; continue; }
    const n = money(b[k]);
    if (n == null || n < 0 || n > max) return bad(`${what} must be a number from 0${k === "loanRate" ? " to 50 (% a year)" : ""}`);
    if (n && !isLoanLine({ section: line.section, dir: line.dir, nominalCode: data.nominalCode ?? line.nominalCode })) return bad("Only a repayment line in Loans and finance on a loan code (23xx) can have an interest rate");
    data[k] = n;
  }
  if (b.rule !== undefined) {
    const r = checkRule({ rule: b.rule, data: b.data }, v.weeks, v.lines.map(l => l.id), line.id);
    if ("error" in r) return bad(r.error);
    if (r.rule === "percent") {
      // no loops: the lines it's a percentage of mustn't (in turn) be a percentage of this one
      const of = (JSON.parse(r.ruleData!) as { of: number[] }).of;
      const uses = (id: number, seen = new Set<number>()): boolean => {
        if (id === line.id) return true;
        if (seen.has(id)) return false;
        seen.add(id);
        const l = v.lines.find(x => x.id === id);
        const lr = l ? ruleOf(l) : null;
        return lr?.rule === "percent" ? lr.data.of.some(x => uses(x, seen)) : false;
      };
      if (of.some(id => uses(id))) return bad("That would go round in a circle: one of those lines is already worked out from this one");
    }
    if (r.rule === "typed" && !typed) data.amounts = JSON.stringify(gridOf(v).lines.find(l => l.id === line.id)!.amounts);
    data.rule = r.rule;
    data.ruleData = r.ruleData;
  }
  await prisma.projectionLine.update({ where: { id: line.id }, data });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const locked = await lockCheck((await ctx.params).id);
  if (locked) return locked;
  const f = await find(ctx);
  if (!f) return bad("That line isn't there any more", 404);
  const users = f.v.lines.filter(l => { const r = ruleOf(l); return r.rule === "percent" && r.data.of.includes(f.line.id); });
  if (users.length) return bad(`${users.map(u => u.name).join(", ")} ${users.length === 1 ? "is" : "are"} worked out as a percentage of this line. Change ${users.length === 1 ? "it" : "them"} first.`);
  await prisma.projectionLine.delete({ where: { id: f.line.id } });
  return NextResponse.json({ ok: true });
}
