import { run } from "./lib.mjs";
import { moveAmounts, moveRepeat, nextWeeks, nextYearEnd } from "../lib/projectionsNextYearCore.ts";

// Finance › Projections: Start next year from this year's main version (15 Dec 2026)
export default () => run("projections-next-year", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const json = r => r.json().catch(() => ({}));
  const [, , member, admin] = users;

  // ── The rules ───────────────────────────────────────────────────────────────
  ok(nextYearEnd("2027-03-31") === "2028-03-31" && nextYearEnd("2028-02-29") === "2029-02-28", "the year end moves on a year (29 Feb becomes 28 Feb)");
  const w = nextWeeks("2026-03-30", 53, "2027-03-31", "2028-03-31");
  ok(w.firstWeek === "2027-03-29" && w.weeks === 53 && w.shift === 0, "a last week whose Friday is after the year end is next year's first week");
  const w2 = nextWeeks("2026-03-30", 52, "2027-03-31", "2028-03-31");
  ok(w2.firstWeek === "2027-03-29" && w2.weeks === 53, "next year runs to the last week whose Friday is on or before its year end");
  const w3 = nextWeeks("2027-03-29", 53, "2028-03-31", "2029-03-31");
  ok(w3.firstWeek === "2028-04-03" && w3.weeks === 52 && w3.shift === 1, "a year whose last Friday is the year end carries on the Monday after");
  ok(JSON.stringify(moveAmounts([1, 2, 3, 4], 1, 4)) === "[2,3,4,0]", "a line's weeks move to the same week of the year, with nothing where there's nothing to take");
  ok(JSON.stringify(moveRepeat({ from: 3, to: null }, 1, 52)) === JSON.stringify({ from: 2, to: null }) && moveRepeat({ from: 0, to: 0 }, 1, 52) === null && moveRepeat({ from: 0, to: 80 }, 1, 52).to === 51, "a repeat's weeks move too; one that had stopped doesn't carry on");

  const made = {};
  try {
    made.entity = await db.entity.create({ data: { name: "ZZ Next year co", slug: "zz-next-year-co" } });
    made.p = await db.projection.create({ data: { entityId: made.entity.id, yearEnd: new Date("2027-03-31"), vatStagger: 2, staffRates: JSON.stringify({ reviewPct: 5, niRate: 15 }), eaClaim: false } });
    const v = await db.projectionVersion.create({ data: { projectionId: made.p.id, number: 1, label: "V1", firstWeek: new Date("2026-03-30"), weeks: 53, createdById: admin.id, openingBalance: 10000, weekNotes: JSON.stringify([{ label: "ZZ", week: 3, text: "show" }]) } });
    const v2 = await db.projectionVersion.create({ data: { projectionId: made.p.id, number: 2, label: "V2", firstWeek: new Date("2026-03-30"), weeks: 53, createdById: admin.id, openingBalance: 10000, weekNotes: "[]" } });
    await db.projection.update({ where: { id: made.p.id }, data: { mainVersionId: v.id } });
    const arr = f => JSON.stringify(Array.from({ length: 53 }, (_, i) => f(i)));
    const sales = await db.projectionLine.create({ data: { versionId: v.id, section: "income", dir: "in", nominalCode: "4000", name: "ZZ Sales", vat: false, amounts: arr(i => i + 1), sortOrder: 0 } });
    await db.projectionLine.create({ data: { versionId: v.id, section: "overhead", dir: "out", nominalCode: "7100", name: "ZZ Rent", vat: false, rule: "repeat", ruleData: JSON.stringify({ amount: 500, every: "month", from: 3, to: null }), amounts: "[]", sortOrder: 1 } });
    await db.projectionLine.create({ data: { versionId: v.id, section: "cost_of_sales", dir: "out", nominalCode: "5000", name: "ZZ Commission", vat: false, rule: "percent", ruleData: JSON.stringify({ of: [sales.id], pct: 10, exVat: true }), amounts: "[]", sortOrder: 3 } });
    await db.projectionLine.create({ data: { versionId: v.id, section: "debt", dir: "out", nominalCode: "2300", name: "ZZ Loan", vat: false, loanRate: 6, loanOwed: 20000, amounts: arr(() => 100), sortOrder: 4 } });
    await db.projectionStaff.create({ data: { versionId: v.id, role: "ZZ Manager", salary: 30000, months: JSON.stringify(Array(12).fill(true)), sortOrder: 0 } });
    await db.projectionStaff.create({ data: { versionId: v.id, role: "ZZ Director", salary: 50000, reviewedSalary: 60000, director: true, months: JSON.stringify(Array(12).fill(true)), sortOrder: 1 } });

    const a = await login(admin.email);
    const go = who => who("/api/finance/projections/next-year", { method: "POST", body: JSON.stringify({ projectionId: made.p.id }) });
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["finance"], allProductions: false, projections: true, financeViewOnly: true }) } });
    ok((await go(await login(member.email))).status === 403, "view-only Finance staff can't start next year");

    let r = await go(a);
    const d = await json(r);
    made.next = d.projectionId;
    ok(r.status === 201 && d.yearEnd === "2028-03-31" && d.firstWeek === "2027-03-29" && d.weeks === 53, "starts the year to 31 Mar 2028 from the week after this year's last one");
    const np = await db.projection.findUnique({ where: { id: d.projectionId }, include: { versions: { include: { lines: { orderBy: { sortOrder: "asc" } }, staff: { orderBy: { sortOrder: "asc" } } } } } });
    const nv = np.versions[0];
    ok(np.versions.length === 1 && nv.label === "V1" && /V1$/.test(nv.source ?? "") && !nv.source.includes("V2"), "made one version, V1, from the main version (not the newest)");
    ok(np.startSource === "The year before" && np.vatStagger === 2 && np.eaClaim === false && JSON.parse(np.staffRates).reviewPct === 0 && JSON.parse(np.staffRates).niRate === 15, "follows on from this year, with its VAT quarters and staff rates (pay review back to 0%)");
    ok(nv.weekNotes === "[]", "week notes aren't copied");
    const L = Object.fromEntries(nv.lines.map(l => [l.name, l]));
    const s2 = JSON.parse(L["ZZ Sales"].amounts);
    ok(s2.length === 53 && s2[0] === 1 && s2[52] === 53, "typed weeks move to the same week of the year");
    ok(L["ZZ Rent"].rule === "repeat" && JSON.parse(L["ZZ Rent"].ruleData).from === 3 && JSON.parse(L["ZZ Rent"].ruleData).amount === 500, "a repeat line keeps repeating, from the same week of the year");
    ok(L["ZZ Commission"].rule === "percent" && JSON.stringify(JSON.parse(L["ZZ Commission"].ruleData).of) === JSON.stringify([L["ZZ Sales"].id]), "a percentage line points at next year's copy");
    ok(L["ZZ Loan"].loanRate === null && L["ZZ Loan"].loanOwed === null, "loans carry on from this year's end, not this year's start");
    ok(nv.staff[0].salary === 31500 && nv.staff[0].reviewedSalary === null && nv.staff[1].salary === 60000, "salaries are what they're paid this year");

    const g = await json(await a(`/api/finance/projections/versions/${nv.id}`));
    const g0 = await json(await a(`/api/finance/projections/versions/${v.id}`));
    ok(g.follow?.on?.versionId === v.id && Math.abs(g.grid.opening[0] - g0.bs.cash.end) < 0.5, "next year's opening cash is this year's year-end cash, from the main version");

    ok((await go(a)).status === 409, "can't start the same next year twice");
    ok((await a("/api/finance/projections/next-year", { method: "POST", body: JSON.stringify({ projectionId: 0 }) })).status === 400, "needs a year to start from");
    void v2;
  } finally {
    if (made.next) await db.projection.delete({ where: { id: made.next } }).catch(() => {});
    if (made.p) await db.projection.delete({ where: { id: made.p.id } }).catch(() => {});
    if (made.entity) await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {});
    await db.user.update({ where: { id: member.id }, data: { permissions: users[2].perms } }).catch(() => {});
  }
});
