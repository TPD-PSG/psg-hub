// Finance › Projections (12 Dec 2026): one saved version — its weeks, lines (with Sage code and part)
// and staff plan. Pay is left out unless the person is an admin or has the See salaries tick.
// Stage 2 (13 Dec 2026): GET also sends the worked-out weekly cash (rules, quarterly VAT, running balance);
// PATCH changes the version's settings (name, opening cash, VAT owed at the start, worked-out VAT, VAT quarters).
// Stage 3 (13 Dec 2026): GET also sends the monthly P&L (whole company and each part) and the balance sheet;
// PATCH also takes depreciation, the Annual Investment Allowance, year-end stock / debtors / creditors, and —
// for the company's year — last year end's figures and the number of associated companies.
// Stage 4 (13 Dec 2026): GET also sends the staff plan's worked-out wages, NI (less Employment Allowance)
// and pension — each person's only with See salaries, the company's monthly totals to everyone; PATCH also
// takes the year's staff rates and whether the company claims the Employment Allowance.
// 13 Dec 2026: a year can follow on from the year before (GET sends follow: on / missing / can; PATCH
// followOn true|false). While it follows, its cash, VAT owed and last year end's figures come from the year
// before and can't be typed; switching it off keeps today's followed figures as typed ones.
// DELETE removes the version (and the year's projection when it was the last one).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { lockCheck } from "@/lib/projectionsLock";
import { bookOfEntity, nominalList } from "@/lib/nominalCodes";
import { FOLLOW, projectionCompanies, yearBefore } from "@/lib/projectionsData";
import { accountsOf, gridOf, loadVersion, parseArr, ruleOf, settingsOf, staffCalcOf, ctPayment } from "@/lib/projectionsVersion";
import { LOAN_INTEREST_CODE, LOAN_INTEREST_NAME, TYPED_GROUPS } from "@/lib/projectionsPL";
import { guessStaffLines, ratesOf } from "@/lib/projectionsStaff";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const idOf = async (ctx: Ctx) => { const n = Number((await ctx.params).id); return Number.isInteger(n) && n > 0 ? n : null; };
const gone = () => NextResponse.json({ error: "That version isn't there any more" }, { status: 404 });

export async function GET(_req: NextRequest, ctx: Ctx) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const id = await idOf(ctx);
  const v = id ? await loadVersion(id) : null;
  if (!v) return gone();
  const [nominals, companies, newest] = await Promise.all([
    nominalList(await bookOfEntity(v.projection.entityId), true), projectionCompanies(),
    prisma.projectionVersion.findFirst({ where: { projectionId: v.projectionId }, orderBy: { number: "desc" }, select: { id: true } }),
  ]);
  const names = new Map(nominals.map(n => [n.code, n.name]));
  const calc = staffCalcOf(v);
  const grid = gridOf(v, calc);
  const people = new Map(calc.people.map(p => [p.id, p]));
  const accounts = await accountsOf(v, grid);
  const can = v.followsOn ? null : await yearBefore(v.projection);
  const [signer, from, yearSigned] = await Promise.all([
    v.signedById ? prisma.user.findUnique({ where: { id: v.signedById }, select: { name: true } }) : null,
    v.rolledFromId ? prisma.projectionVersion.findUnique({ where: { id: v.rolledFromId }, select: { label: true } }) : null,
    prisma.projectionVersion.findFirst({ where: { projectionId: v.projectionId, signedAt: { not: null }, id: { not: v.id } }, select: { label: true } }),
  ]);
  const byLine = new Map(grid.lines.map(l => [l.id, l]));
  return NextResponse.json({
    id: v.id, label: v.label, number: v.number, source: v.source, createdAt: v.createdAt.toISOString(), by: v.createdBy?.name ?? null, latest: newest?.id === v.id, main: (v.projection.mainVersionId != null && (await prisma.projectionVersion.count({ where: { id: v.projection.mainVersionId, projectionId: v.projectionId } })) > 0 ? v.projection.mainVersionId : newest?.id) === v.id,
    company: v.projection.entity.name, entityId: v.projection.entityId, yearEnd: v.projection.yearEnd.toISOString().slice(0, 10),
    settings: { openingBalance: v.openingBalance, openingVat: v.openingVat, vatWorked: v.vatWorked, vatStagger: v.projection.vatStagger,
      startsFrom: v.projection.startsFrom ? v.projection.startsFrom.toISOString().slice(0, 10) : null, startWeek: settingsOf(v).startWeek },
    follow: { on: v.followsOn, missing: v.followMissing, can },
    signed: v.signedAt ? { at: v.signedAt.toISOString(), by: signer?.name ?? null, note: v.signedNote } : null,
    yearSigned: yearSigned?.label ?? null, admin: who.admin,
    actual: v.actualWeeks ? { weeks: v.actualWeeks, through: grid.dates[v.actualWeeks - 1] ?? null, from: from?.label ?? null } : null,
    parts: companies.find(c => c.id === v.projection.entityId)?.parts ?? [],
    ct: (() => { const c = ctPayment(v, grid.dates); return { switchOn: c.switchOn, owed: c.owed, due: c.due, typed: c.typed, week: c.week }; })(),
    groupCompanies: companies.filter(c => c.id !== v.projection.entityId).map(c => ({ id: c.id, name: c.label })),
    weeks: grid.dates,
    notes: parseArr(v.weekNotes, []),
    plNotes: plNotesOf(v.plNotes),
    lines: v.lines.map(l => {
      const g = byLine.get(l.id)!;
      const r = ruleOf(l);
      return {
        id: l.id, section: l.section, dir: l.dir, nominalCode: l.nominalCode, otherEntityId: l.otherEntityId, note: l.note, cellNotes: cellNotesOf(l.cellNotes), loanRate: l.loanRate, loanOwed: l.loanOwed, loanCarry: v.loanCarry?.[l.id] ?? null, nominalName: names.get(l.nominalCode) ?? null, name: l.name,
        part: l.part ? { id: l.part.id, name: l.part.shortName || l.part.name } : null, vat: l.vat,
        rule: r.rule, ruleData: r.data, amounts: g.amounts, total: g.total, replaced: g.replaced,
      };
    }),
    grid: { sections: grid.sections, vat: grid.vat, auto: grid.lines.filter(l => l.id < 0 && l.id > -10), moneyIn: grid.moneyIn, moneyOut: grid.moneyOut, net: grid.net, opening: grid.opening, closing: grid.closing, lowest: grid.lowest, yearEnd: grid.yearEnd },
    pl: accounts.pl, bs: accounts.bs, plSettings: accounts.plSettings, yearWeeks: accounts.yearWeeks, nominalNames: { [LOAN_INTEREST_CODE]: LOAN_INTEREST_NAME, ...Object.fromEntries(names) }, loans: accounts.loans, earned: accounts.earned,
    // a signed-off version opens read-only (13 Dec 2026); mayEdit = can still save it as a new version
    seeSalaries: who.seeSalaries, canEdit: who.canEdit && !v.signedAt, mayEdit: who.canEdit,
    staff: v.staff.map(s => {
      const p = people.get(s.id)!;
      return {
        id: s.id, role: s.role, name: s.name, company: s.company, entityId: s.entityId, office: s.office, director: s.director, months: parseArr<boolean>(s.months, []), counted: p.counted,
        salary: who.seeSalaries ? s.salary : null, niOverride: who.seeSalaries ? s.niOverride : null, pensionOverride: who.seeSalaries ? s.pensionOverride : null,
        reviewedSalary: who.seeSalaries ? s.reviewedSalary : null, paid: who.seeSalaries ? p.paid : null,
        worked: who.seeSalaries ? p.totals : null,
      };
    }),
    staffPlan: {
      rates: calc.rates, eaClaim: calc.eaClaim, months: calc.months, totals: calc.totals,
      employers: companies.flatMap(c => c.parts.map(p => ({ id: p.id, name: p.name, company: c.id }))),
      linked: v.lines.filter(l => ruleOf(l).rule === "staff").map(l => l.id),
      guess: guessStaffLines(v.lines),
    },
  });
}

const cellNotesOf = (raw: string | null): Record<string, string> => { try { const o = JSON.parse(raw ?? "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch { return {}; } };
const plNotesOf = (raw: string | null) => { try { const o = JSON.parse(raw ?? "{}") as { rows?: Record<string, string>; months?: Record<string, string> }; return { rows: o.rows ?? {}, months: o.months ?? {} }; } catch { return { rows: {}, months: {} }; } };
const WEEK_NOTE = "Note"; // the label of a note typed in the Hub (imported ones keep their workbook row's name)

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const id = await idOf(ctx);
  const v = id ? await prisma.projectionVersion.findUnique({ where: { id }, select: { id: true, projectionId: true, yearEndTyped: true, signedAt: true, projection: { select: { startSource: true, entityId: true, yearEnd: true } } } }) : null;
  if (!v) return gone();
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  // keep the followed figures as typed ones, so nothing jumps (for "Type my own instead" and signing off)
  const freezeFollow = async () => {
    if (v.projection.startSource !== FOLLOW) return;
    const now = await loadVersion(v.id);
    const f = now?.followsOn;
    await prisma.$transaction([
      prisma.projection.update({ where: { id: v.projectionId }, data: f ? { startBalances: now!.projection.startBalances, lossesBrought: now!.projection.lossesBrought, startSource: `Typed in (from the year to ${new Date(`${f.yearEnd}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}, ${f.label})` } : { startSource: "Typed in" } }),
      ...(f ? [prisma.projectionVersion.updateMany({ where: { projectionId: v.projectionId }, data: { openingBalance: f.cash, openingVat: f.vat } })] : []),
    ]);
  };
  // signing off (agreed) and unlocking: admins only (13 Dec 2026)
  if (b.signOff !== undefined) {
    if (!who.admin) return NextResponse.json({ error: "Only an admin can sign off or unlock a version" }, { status: 403 });
    if (b.signOff === true) {
      if (v.signedAt) return NextResponse.json({ ok: true });
      await freezeFollow(); // a signed-off year can't move when the year before changes
      await prisma.projectionVersion.update({ where: { id: v.id }, data: { signedAt: new Date(), signedById: who.userId, signedNote: String(b.note ?? "").trim().slice(0, 300) || null } });
    } else {
      await prisma.projectionVersion.update({ where: { id: v.id }, data: { signedAt: null, signedById: null, signedNote: null } });
    }
    return NextResponse.json({ ok: true });
  }
  // a signed-off version: only its name, the warning levels and main can change; the year's shared figures
  // are locked while any version of it is signed off
  const VERSION_KEYS = ["plNote", "weekNote", "openingBalance", "openingVat", "vatWorked", "depYears", "depOpening", "aia", "yearEndTyped", "debtorDays", "creditorDays"];
  const YEAR_KEYS = ["followOn", "startsFrom", "vatStagger", "associated", "startBalances", "staffRates", "eaClaim", "ctAuto", "lossesBrought"];
  if (VERSION_KEYS.some(k => b[k] !== undefined)) { const locked = await lockCheck(v.id); if (locked) return locked; }
  if (YEAR_KEYS.some(k => b[k] !== undefined)) { const locked = await lockCheck(v.id, true); if (locked) return locked; }
  // a note on one week (16 Dec 2026, Toby: "so i can note which shows we're expecting for each week"):
  // { weekNote: { week, text } } sets this version's typed note for that week; empty text removes it.
  // Notes that came in with an imported workbook stay as they are.
  if (b.weekNote !== undefined) {
    const n = b.weekNote as { week?: unknown; text?: unknown } | null;
    const row = await prisma.projectionVersion.findUnique({ where: { id: v.id }, select: { weeks: true, weekNotes: true } });
    const week = Number(n?.week);
    if (!row || !Number.isInteger(week) || week < 0 || week >= row.weeks) return NextResponse.json({ error: "That week isn't in this version" }, { status: 400 });
    const text = String(n?.text ?? "").trim().slice(0, 500);
    const notes = parseArr<{ label: string; week: number; text: string }>(row.weekNotes, []).filter(x => !(x.week === week && x.label === WEEK_NOTE));
    if (text) notes.push({ label: WEEK_NOTE, week, text });
    notes.sort((x, y) => x.week - y.week);
    await prisma.projectionVersion.update({ where: { id: v.id }, data: { weekNotes: JSON.stringify(notes) } });
    return NextResponse.json({ ok: true });
  }
  // a note on the P&L (16 Dec 2026): { plNote: { row: "4000" } | { month: 0–11 }, text }; empty text removes it
  if (b.plNote !== undefined) {
    const n = b.plNote as { row?: unknown; month?: unknown; text?: unknown } | null;
    const row = typeof n?.row === "string" && n.row.trim() ? n.row.trim().slice(0, 60) : null;
    const month = n?.month !== undefined && n?.month !== null ? Number(n.month) : null;
    if (!row && !(month != null && Number.isInteger(month) && month >= 0 && month <= 11)) return NextResponse.json({ error: "Say which row or month the note is for" }, { status: 400 });
    const now = await prisma.projectionVersion.findUnique({ where: { id: v.id }, select: { plNotes: true } });
    const notes = plNotesOf(now?.plNotes ?? null);
    const text = String(n?.text ?? "").trim().slice(0, 1000);
    const bag = row ? notes.rows : notes.months, key = row ?? String(month);
    if (text) bag[key] = text; else delete bag[key];
    await prisma.projectionVersion.update({ where: { id: v.id }, data: { plNotes: JSON.stringify(notes) } });
    return NextResponse.json({ ok: true });
  }
  // the year's main version (13 Dec 2026)
  if (typeof b.makeMain === "boolean") {
    await prisma.projection.update({ where: { id: v.projectionId }, data: { mainVersionId: b.makeMain ? v.id : null } });
    return NextResponse.json({ ok: true });
  }
  // following on from the year before
  if (b.followOn === true) {
    if (!(await yearBefore(v.projection))) return NextResponse.json({ error: "There's no earlier year for this company to follow on from: import or start that year first" }, { status: 400 });
    await prisma.projection.update({ where: { id: v.projectionId }, data: { startSource: FOLLOW } });
    return NextResponse.json({ ok: true });
  }
  if (b.followOn === false) {
    await freezeFollow();
    return NextResponse.json({ ok: true });
  }
  if (v.projection.startSource === FOLLOW && (b.openingBalance !== undefined || b.openingVat !== undefined || b.startBalances !== undefined))
    return NextResponse.json({ error: "This year follows on from the year before, so its starting figures come from there. Choose \"Type my own\" first to change them." }, { status: 400 });
  const data: { label?: string; openingBalance?: number; openingVat?: number; vatWorked?: boolean; depYears?: number; depOpening?: number; aia?: boolean; debtorDays?: number | null; creditorDays?: number | null; yearEndTyped?: string; warnBelow?: number } = {};
  const proj: { startsFrom?: Date | null; vatStagger?: number; associated?: number | null; startBalances?: string; startSource?: string; staffRates?: string; eaClaim?: boolean; ctAuto?: boolean; lossesBrought?: number; alertDrift?: number } = {};
  const bad = (error: string) => NextResponse.json({ error }, { status: 400 });
  const money = (x: unknown) => { const n = Number(x); return x !== null && x !== "" && Number.isFinite(n) && Math.abs(n) <= 1e10 ? Math.round(n * 100) / 100 : null; };
  if (b.label !== undefined) {
    const label = String(b.label ?? "").trim().slice(0, 40);
    if (!label) return NextResponse.json({ error: "Give the version a name, like V9" }, { status: 400 });
    data.label = label;
  }
  for (const k of ["openingBalance", "openingVat"] as const) {
    if (b[k] === undefined) continue;
    const n = Number(b[k]);
    if (b[k] === null || b[k] === "" || !Number.isFinite(n) || Math.abs(n) > 1e10) return NextResponse.json({ error: k === "openingBalance" ? "Give the cash at the start as a number" : "Give the VAT owed at the start as a number" }, { status: 400 });
    data[k] = Math.round(n * 100) / 100;
  }
  if (b.vatWorked !== undefined) data.vatWorked = b.vatWorked === true;
  if (b.vatStagger !== undefined) {
    const stagger = Number(b.vatStagger);
    if (![1, 2, 3].includes(stagger)) return bad("Choose when the VAT quarters end");
    proj.vatStagger = stagger;
  }
  if (b.depYears !== undefined) {
    const n = Number(b.depYears);
    if (!Number.isInteger(n) || n < 0 || n > 50) return bad("Depreciate over 0 (off) to 50 years");
    data.depYears = n;
  }
  if (b.depOpening !== undefined) {
    const n = money(b.depOpening);
    if (n == null || n < 0) return bad("Give the depreciation on assets held at the start as £0 or more");
    data.depOpening = n;
  }
  if (b.aia !== undefined) data.aia = b.aia === true;
  // the P&L counted when earned: days clients take to pay, days we take to pay (blank: not set)
  for (const k of ["debtorDays", "creditorDays"] as const) {
    if (b[k] === undefined) continue;
    if (b[k] === null || b[k] === "") { data[k] = null; continue; }
    const n = Number(b[k]);
    if (!Number.isInteger(n) || n < 0 || n > 180) return bad("Give the days as a whole number from 0 to 180");
    data[k] = n;
  }
  if (b.warnBelow !== undefined) {
    const n = money(b.warnBelow);
    if (n == null) return bad("Give the level to warn below as a number (0 = when cash goes below £0)");
    data.warnBelow = n;
  }
  if (b.yearEndTyped !== undefined) {
    const raw = (b.yearEndTyped && typeof b.yearEndTyped === "object" ? b.yearEndTyped : {}) as Record<string, unknown>;
    let had: Record<string, unknown> = {};
    try { had = JSON.parse(v.yearEndTyped) ?? {}; } catch { /* start again */ }
    for (const k of ["stock", "debtors", "creditors"] as const) {
      if (raw[k] === undefined) continue;
      if (raw[k] === null || raw[k] === "") { delete had[k]; continue; }
      const n = money(raw[k]);
      if (n == null) return bad("Give the year-end figures as numbers (or leave them blank to carry the start on)");
      had[k] = n;
    }
    data.yearEndTyped = JSON.stringify(had);
  }
  // 16 Dec 2026: the projection starts part-way through the year (blank = with the year)
  if (b.startsFrom !== undefined) {
    if (b.startsFrom === null || b.startsFrom === "") proj.startsFrom = null;
    else {
      const d = String(b.startsFrom);
      const ye = v.projection.yearEnd.toISOString().slice(0, 10);
      const yStart = new Date(Date.UTC(v.projection.yearEnd.getUTCFullYear() - 1, v.projection.yearEnd.getUTCMonth(), v.projection.yearEnd.getUTCDate() + 1)).toISOString().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(`${d}T00:00:00Z`)) || d < yStart || d > ye) return bad("Choose a start day inside the year");
      proj.startsFrom = d === yStart ? null : new Date(`${d}T00:00:00Z`);
    }
  }
  // 13 Dec 2026: pay last year's corporation tax automatically; trading losses brought forward
  if (b.ctAuto !== undefined) proj.ctAuto = b.ctAuto === true;
  if (b.alertDrift !== undefined) {
    const n = money(b.alertDrift ?? 0);
    if (n == null || n < 0) return bad("Give the alert level as a figure of £0 or more (0 turns it off)");
    proj.alertDrift = n;
  }
  if (b.lossesBrought !== undefined) {
    if (v.projection.startSource === FOLLOW) return bad("This year follows on from the year before, so its losses brought forward come from there");
    const n = money(b.lossesBrought ?? 0);
    if (n == null || n < 0) return bad("Give the losses brought forward as a figure of £0 or more");
    proj.lossesBrought = n;
  }
  if (b.associated !== undefined) {
    if (b.associated === null || b.associated === "") proj.associated = null;
    else {
      const n = Number(b.associated);
      if (!Number.isInteger(n) || n < 0 || n > 50) return bad("Give the number of associated companies (0 or more)");
      proj.associated = n;
    }
  }
  if (b.startBalances !== undefined) {
    const raw = (b.startBalances && typeof b.startBalances === "object" ? b.startBalances : {}) as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const g of TYPED_GROUPS) {
      if (raw[g] === undefined || raw[g] === null || raw[g] === "") continue;
      const n = money(raw[g]);
      if (n == null) return bad("Give last year end's figures as numbers");
      out[g] = n;
    }
    proj.startBalances = JSON.stringify(out);
    proj.startSource = "Typed in";
  }
  if (b.staffRates !== undefined) {
    const raw = (b.staffRates && typeof b.staffRates === "object" ? b.staffRates : {}) as Record<string, unknown>;
    const had = await prisma.projection.findUnique({ where: { id: v.projectionId }, select: { staffRates: true } });
    const out = ratesOf(had?.staffRates);
    const limits = { niRate: [0, 50, "Give the employer NI rate as a percentage (0 to 50)"], niThreshold: [0, 1e6, "Give the NI threshold as £0 or more a year"], pensionRate: [0, 50, "Give the pension rate as a percentage (0 to 50)"], ea: [0, 1e6, "Give the Employment Allowance as £0 or more"], reviewPct: [-50, 100, "Give the pay review as a percentage (−50 to 100; 0 for no change)"] } as const;
    for (const k of Object.keys(limits) as (keyof typeof limits)[]) {
      if (raw[k] === undefined) continue;
      const n = Number(raw[k]);
      if (raw[k] === null || raw[k] === "" || !Number.isFinite(n) || n < limits[k][0] || n > limits[k][1]) return bad(limits[k][2]);
      out[k] = Math.round(n * 100) / 100;
    }
    proj.staffRates = JSON.stringify(out);
  }
  if (b.eaClaim !== undefined) proj.eaClaim = b.eaClaim === true;
  await prisma.$transaction([
    prisma.projectionVersion.update({ where: { id: v.id }, data }),
    ...(Object.keys(proj).length ? [prisma.projection.update({ where: { id: v.projectionId }, data: proj })] : []),
  ]);
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const id = await idOf(ctx);
  const v = id ? await prisma.projectionVersion.findUnique({ where: { id }, select: { id: true, projectionId: true } }) : null;
  if (!v) return gone();
  const locked = await lockCheck(v.id);
  if (locked) return locked;
  await prisma.projectionVersion.delete({ where: { id: v.id } });
  await prisma.projection.updateMany({ where: { id: v.projectionId, mainVersionId: v.id }, data: { mainVersionId: null } });
  if (!(await prisma.projectionVersion.count({ where: { projectionId: v.projectionId } }))) await prisma.projection.delete({ where: { id: v.projectionId } });
  return NextResponse.json({ ok: true });
}
