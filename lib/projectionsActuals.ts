// Finance › Projections (13 Dec 2026, extras): gathering the real money for a version's past weeks — the
// rules are in projectionsActualsCore. Money is the company's (and its parts'): Wise feed lines, coded by
// what they're matched to, plus payments recorded on its invoices that no bank line covers (cheques, cash,
// another bank). Lines set aside on the bank feed are left out. The bank balance is the latest per company,
// taken as the start of its week (as Hub figures does), and the projection's weeks run on from it.
import { prisma } from "@/lib/prisma";
import { bookOfEntity } from "@/lib/nominalCodes";
import { projectionCompanies } from "@/lib/projectionsData";
import { actualsCompare, fromBank, pastMonths, splitByLines, type Movement, type ProjLine } from "@/lib/projectionsActualsCore";
import { settingsOf, type LoadedVersion } from "@/lib/projectionsVersion";
import { londonToday } from "@/lib/today";

type Grid = { dates: string[]; moneyIn: number[]; moneyOut: number[]; net: number[]; opening: number[]; closing: number[]; lines: { id: number; amounts: number[]; replaced: boolean }[]; vat: { amounts: number[] } | null };
const IN_SECTIONS = new Set(["income", "other_in"]);
const iso = (d: Date) => d.toISOString().slice(0, 10);

type Inv = { type: string; nominalCode: string | null; lines: { quantity: number; unitPrice: number; nominalCode: string | null }[] };
const codesOf = (inv: Inv, amount: number) => splitByLines(amount, inv.lines.map(l => ({ net: l.quantity * l.unitPrice, code: l.nominalCode })), inv.nominalCode);
const invSelect = { type: true, nominalCode: true, lines: { select: { quantity: true, unitPrice: true, nominalCode: true } } } as const;

/** The real money from the version's first week to the day before `today` (13 Dec 2026: on its own so rolling
 *  the real figures in can use it), and the company's latest bank balances. */
export async function movesFor(v: LoadedVersion, dates: string[], today = londonToday()) {
  const company = (await projectionCompanies()).find(c => c.id === v.projection.entityId);
  const members = company ? company.parts.map(p => p.id) : [v.projection.entityId];
  const from = dates.length ? new Date(`${dates[0]}T00:00:00Z`) : new Date(`${today}T00:00:00Z`);
  const to = new Date(`${today}T00:00:00Z`);
  const [bank, pays, balances] = await Promise.all([
    prisma.bankLine.findMany({
      where: { entityId: { in: members }, currency: "GBP", status: { not: "ignored" }, date: { gte: from, lt: to } },
      select: { date: true, amount: true, direction: true, nominalCode: true, paymentId: true, expenseId: true, invoice: { select: invSelect } },
    }),
    prisma.invoicePayment.findMany({
      where: { kind: { in: ["payment", "refund"] }, paidOn: { gte: from, lt: to }, invoice: { entityId: { in: members }, kind: "invoice" } },
      select: { id: true, amount: true, paidOn: true, kind: true, invoice: { select: invSelect } },
    }),
    prisma.bankBalance.findMany({ where: { entityId: { in: members } }, orderBy: { asOf: "desc" }, select: { entityId: true, amount: true, asOf: true } }),
  ]);
  const expenseIds = [...new Set(bank.map(b => b.expenseId).filter((x): x is number => x != null))];
  const expenses = expenseIds.length ? await prisma.productionExpense.findMany({ where: { id: { in: expenseIds } }, select: { id: true, nominalCode: true } }) : [];
  const expCode = new Map(expenses.map(e => [e.id, e.nominalCode]));
  const covered = new Set(bank.map(b => b.paymentId).filter((x): x is number => x != null));

  const moves: Movement[] = [];
  for (const b of bank) {
    const dir = b.direction === "out" ? "out" : "in";
    const amount = Math.abs(b.amount);
    const parts = b.invoice ? codesOf(b.invoice, amount) : [{ code: b.nominalCode ?? (b.expenseId ? expCode.get(b.expenseId) ?? null : null), amount }];
    for (const p of parts) moves.push({ date: iso(b.date), dir, amount: p.amount, code: p.code, source: "wise" });
  }
  for (const p of pays) {
    if (covered.has(p.id)) continue;
    const sales = p.invoice.type === "sales";
    const dir = (sales ? p.kind !== "refund" : p.kind === "refund") ? "in" : "out";
    for (const c of codesOf(p.invoice, Math.abs(p.amount))) moves.push({ date: iso(p.paidOn), dir, amount: c.amount, code: c.code, source: "payment" });
  }
  return { moves, balances };
}

export async function actualsFor(v: LoadedVersion, grid: Grid, today = londonToday()) {
  const dates = grid.dates;
  const got = await movesFor(v, dates, today);
  // a projection that starts part-way through the year (16 Dec 2026): money before its first week isn't compared
  const from = dates[settingsOf(v).startWeek] ?? null;
  const moves = from ? got.moves.filter(m => m.date >= from) : got.moves, balances = got.balances;

  const lineOf = new Map(v.lines.map(l => [l.id, l]));
  const lines: ProjLine[] = grid.lines.filter(l => !l.replaced).map(l => {
    const src = lineOf.get(l.id);
    return { dir: src && IN_SECTIONS.has(src.section) ? "in" : "out", code: src?.nominalCode ?? "", amounts: l.amounts };
  });
  const cmp = actualsCompare(dates, today, grid, lines, grid.vat?.amounts ?? null, moves);

  // the latest balance for each company in the group, added up, dated by the oldest of them
  const latest = new Map<number, { amount: number; asOf: string }>();
  for (const b of balances) if (!latest.has(b.entityId) && iso(b.asOf) <= today) latest.set(b.entityId, { amount: b.amount, asOf: iso(b.asOf) });
  const real = latest.size ? { amount: Math.round([...latest.values()].reduce((t, b) => t + b.amount, 0) * 100) / 100, asOf: [...latest.values()].map(b => b.asOf).sort()[0] } : null;
  const cash = fromBank(dates, grid.net, real);

  const codes = [...new Set(cmp.rows.map(r => r.code).filter((c): c is string => !!c))];
  const names = new Map((codes.length ? await prisma.nominalCode.findMany({ where: { book: await bookOfEntity(v.projection.entityId), code: { in: codes } }, select: { code: true, name: true } }) : []).map(n => [n.code, n.name]));
  return {
    ...cmp,
    rows: cmp.rows.map(r => ({ ...r, name: r.code ? names.get(r.code) ?? null : null })),
    months: pastMonths(dates, cmp.week),
    dates: dates.slice(0, cmp.weeks),
    bank: real, cash: cash && { ...cash, projectedYearEnd: grid.closing.at(-1) ?? null, projectedAtBank: grid.opening[cash.week] ?? null },
  };
}
