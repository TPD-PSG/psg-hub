import { run } from "./lib.mjs";

// Finance › Projections: the whole group's year as a PDF, any time (15 Dec 2026)
export default () => run("projections-group-report", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const made = [];
  const YE = "2031-03-31";
  try {
    const a = await login(admin.email);
    let r = await a(`/api/finance/projections/group/report?yearEnd=${YE}`);
    ok(r.status === 400, "a year with no projections says so");
    for (const [name, open] of [["ZZ Report one", 20000], ["ZZ Report two", 5000]]) {
      const e = await db.entity.create({ data: { name, slug: name.toLowerCase().replace(/ /g, "-") } });
      const p = await db.projection.create({ data: { entityId: e.id, yearEnd: new Date(`${YE}T00:00:00Z`) } });
      const v = await db.projectionVersion.create({ data: { projectionId: p.id, number: 1, label: "V1", firstWeek: new Date("2030-04-01"), weeks: 52, createdById: admin.id, openingBalance: open, weekNotes: "[]" } });
      await db.projectionLine.create({ data: { versionId: v.id, section: "income", dir: "in", name: "ZZ Sales", nominalCode: "4000", amounts: JSON.stringify(Array(52).fill(1000)), sortOrder: 0 } });
      // staff plan: one has a stayer, a joiner (not paid in April) and a leaver (not paid in March); two has one stayer
      const yr = (from, to) => JSON.stringify(Array.from({ length: 12 }, (_, i) => i >= from && i <= to));
      const people = name === "ZZ Report one" ? [yr(0, 11), yr(3, 11), yr(0, 8)] : [yr(0, 11)];
      for (const [i, months] of people.entries()) await db.projectionStaff.create({ data: { versionId: v.id, role: `ZZ Role ${i}`, salary: 30000, months, sortOrder: i } });
      made.push({ e, p });
    }
    r = await a(`/api/finance/projections/group/report?yearEnd=${YE}`);
    const buf = Buffer.from(await r.arrayBuffer());
    ok(r.status === 200 && r.headers.get("content-type") === "application/pdf" && buf.subarray(0, 4).toString() === "%PDF", `the group report comes as a PDF (${r.status} ${r.status === 200 ? "" : buf.toString().slice(0, 120)})`);
    const gj = await (await a(`/api/finance/projections/group?yearEnd=${YE}`)).json();
    const tot = x => Math.round((x ?? []).reduce((t, n) => t + n, 0));
    ok(tot(gj.moneyIn) === 104000 && tot(gj.moneyOut) > 0, `the group's money in and out add up each company's (sales in; their VAT out)`);
    ok(gj.companies?.every(c => tot(c.moneyIn) === 52000), "each company's money in is kept too");
    const one = gj.companies?.find(c => c.name === "ZZ Report one")?.employees, two = gj.companies?.find(c => c.name === "ZZ Report two")?.employees;
    ok(one?.start === 2 && one?.end === 2 && two?.start === 1 && two?.end === 1 && gj.employees?.start === 3 && gj.employees?.end === 3, `employees at the start and end of the year, each company and the group (${JSON.stringify([one, two, gj.employees])})`);
    ok(/Group report 2031-03-31\.pdf/.test(r.headers.get("content-disposition") ?? ""), "it's named for the year");
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["finance"], allProductions: false }) } });
    const m = await login(member.email);
    ok((await m(`/api/finance/projections/group/report?yearEnd=${YE}`)).status === 403, "it needs the Projections tick");
  } finally {
    for (const x of made) { await db.projection.delete({ where: { id: x.p.id } }).catch(() => {}); await db.entity.delete({ where: { id: x.e.id } }).catch(() => {}); }
    await db.user.update({ where: { id: member.id }, data: { permissions: users[2].perms } }).catch(() => {});
  }
});
